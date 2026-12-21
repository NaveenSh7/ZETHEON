"""
Writes model/vision.onnx: the photo half of BioCLIP 2.5 as an ONNX graph.

The graph holds no weights. It points into model/vision.bin, which is a plain
slice of the published safetensors file (see setup.mjs), so nothing is converted
and nobody needs Python to run Zetheon. Rerun this only to change the graph:

    pip install onnx
    python identifier/build-graph.py <header.json>

where header.json is the JSON header of open_clip_model.safetensors.
"""

import json
import sys
from pathlib import Path

import numpy as np
from onnx import TensorProto, checker, helper, numpy_helper, save

WIDTH, HEADS, LAYERS, PATCHES = 1280, 16, 32, 256
TOKENS = PATCHES + 1

header = json.loads(Path(sys.argv[1]).read_text())
visual = {
    name.removeprefix("visual."): tensor
    for name, tensor in header.items()
    if name.startswith("visual.")
}
start = min(tensor["data_offsets"][0] for tensor in visual.values())

nodes, initializers = [], []


def weight(name):
    """Refers to a tensor where it already sits in vision.bin."""
    tensor = visual[name]
    begin, end = tensor["data_offsets"]
    proto = TensorProto(
        name=name,
        data_type=TensorProto.FLOAT,
        dims=tensor["shape"],
        data_location=TensorProto.EXTERNAL,
    )
    for key, value in (
        ("location", "vision.bin"),
        ("offset", begin - start),
        ("length", end - begin),
    ):
        proto.external_data.add(key=key, value=str(value))
    initializers.append(proto)
    return name


def constant(name, values, dtype=np.int64):
    initializers.append(numpy_helper.from_array(np.array(values, dtype=dtype), name))
    return name


def add(op, inputs, output, **attributes):
    domain = attributes.pop("domain", "")
    nodes.append(helper.make_node(op, inputs, [output], domain=domain, **attributes))
    return output


def norm(value, name):
    return add(
        "LayerNormalization",
        [value, weight(f"{name}.weight"), weight(f"{name}.bias")],
        f"{name}.out",
        axis=-1,
        epsilon=1e-5,
    )


def linear(value, matrix, bias, output):
    # Gemm reads PyTorch's layout directly, so the weights don't need transposing.
    return add("Gemm", [value, weight(matrix), weight(bias)], output, transB=1)


constant("to_patches", [WIDTH, PATCHES])
constant("to_class", [1, WIDTH])
constant("to_heads", [TOKENS, 3, HEADS, WIDTH // HEADS])
constant("to_tokens", [TOKENS, WIDTH])
constant("scale", (WIDTH // HEADS) ** -0.5, np.float32)
for index, name in enumerate(("query", "key", "value")):
    constant(name, index)
constant("class_token", [0])

x = add("Conv", ["photo", weight("conv1.weight")], "conv1", strides=[14, 14], kernel_shape=[14, 14])
x = add("Reshape", [x, "to_patches"], "patches_flat")
x = add("Transpose", [x], "patches", perm=[1, 0])
cls = add("Reshape", [weight("class_embedding"), "to_class"], "class_row")
x = add("Concat", [cls, x], "tokens", axis=0)
x = add("Add", [x, weight("positional_embedding")], "positioned")
x = norm(x, "ln_pre")

for layer in range(LAYERS):
    block = f"transformer.resblocks.{layer}"
    h = norm(x, f"{block}.ln_1")
    h = linear(h, f"{block}.attn.in_proj_weight", f"{block}.attn.in_proj_bias", f"{block}.qkv")
    h = add("Reshape", [h, "to_heads"], f"{block}.qkv_split")
    parts = [
        add("Gather", [h, name], f"{block}.{name}_raw", axis=1) for name in ("query", "key", "value")
    ]
    q = add("Transpose", [parts[0]], f"{block}.q", perm=[1, 0, 2])
    k = add("Transpose", [parts[1]], f"{block}.k", perm=[1, 2, 0])
    v = add("Transpose", [parts[2]], f"{block}.v", perm=[1, 0, 2])
    h = add("MatMul", [q, k], f"{block}.scores")
    h = add("Mul", [h, "scale"], f"{block}.scaled")
    h = add("Softmax", [h], f"{block}.attention", axis=-1)
    h = add("MatMul", [h, v], f"{block}.mixed")
    h = add("Transpose", [h], f"{block}.mixed_back", perm=[1, 0, 2])
    h = add("Reshape", [h, "to_tokens"], f"{block}.merged")
    h = linear(h, f"{block}.attn.out_proj.weight", f"{block}.attn.out_proj.bias", f"{block}.attn_out")
    x = add("Add", [x, h], f"{block}.after_attention")
    h = norm(x, f"{block}.ln_2")
    h = linear(h, f"{block}.mlp.c_fc.weight", f"{block}.mlp.c_fc.bias", f"{block}.wide")
    h = add("Gelu", [h], f"{block}.gelu")
    h = linear(h, f"{block}.mlp.c_proj.weight", f"{block}.mlp.c_proj.bias", f"{block}.mlp_out")
    x = add("Add", [x, h], f"{block}.out")

x = add("Gather", [x, "class_token"], "summary", axis=0)
x = norm(x, "ln_post")
x = add("MatMul", [x, weight("proj")], "projected")
add("LpNormalization", [x], "embedding", axis=-1, p=2)

graph = helper.make_graph(
    nodes,
    "bioclip-2.5-vision",
    [helper.make_tensor_value_info("photo", TensorProto.FLOAT, [1, 3, 224, 224])],
    [helper.make_tensor_value_info("embedding", TensorProto.FLOAT, [1, 1024])],
    initializers,
)
model = helper.make_model(graph, opset_imports=[helper.make_opsetid("", 20)], ir_version=10)
target = Path(__file__).parent / "model" / "vision.onnx"
target.write_bytes(model.SerializeToString())
used = {proto.name for proto in initializers}
assert used >= set(visual), f"weights left out: {set(visual) - used}"
print(f"Wrote {target} ({target.stat().st_size // 1024} KB, {len(visual)} weights)")
