"""
Writes model/vision-int8.onnx and model/vision-int8.bin: the photo half of BioCLIP 2.5
with its weights stored as 8-bit numbers instead of 32-bit ones.

It is a quarter of the size (0.64 GB instead of 2.5 GB), about twice as fast on a
processor, and needs under 1 GB of memory to run. On 300 India photos taken after the
model was published it was as accurate as the full model (247 and 245 right; the same
top answer on 289). model.mjs uses it whenever it is there.

Needs the full model (npm run identifier:setup) and about 6 GB of free memory, so run it
on a computer rather than the small server. Takes about five minutes:

    pip install onnx==1.24.0 onnxruntime==1.32.0
    python identifier/make-int8.py
"""

import os
import shutil
import tempfile
from pathlib import Path

import numpy as np
import onnx
from onnx import helper, numpy_helper
from onnxruntime.quantization import QuantType, quantize_dynamic

folder = Path(__file__).parent / "model"
model = onnx.load(str(folder / "vision.onnx"))
initializers = {i.name: i for i in model.graph.initializer}

# The quantizer understands MatMul, not Gemm: Gemm(x, W, b, transB=1) becomes
# MatMul(x, W transposed) + b. Only these weight layers are made 8-bit; the attention
# steps, which multiply two sets of the photo's own numbers, stay full precision.
nodes, targets, replaced = [], [], set()
for index, node in enumerate(model.graph.node):
    if node.op_type == "Gemm":
        attributes = {a.name: helper.get_attribute_value(a) for a in node.attribute}
        assert attributes.get("transB") == 1 and not attributes.get("transA"), attributes
        assert attributes.get("alpha", 1.0) == 1.0 and attributes.get("beta", 1.0) == 1.0
        value, weight, bias = node.input
        matrix = numpy_helper.to_array(initializers[weight])
        model.graph.initializer.append(
            numpy_helper.from_array(np.ascontiguousarray(matrix.T), f"{weight}.t")
        )
        replaced.add(weight)
        middle = f"{node.output[0]}.mm"
        nodes.append(helper.make_node("MatMul", [value, f"{weight}.t"], [middle], name=f"linear{index}"))
        nodes.append(helper.make_node("Add", [middle, bias], [node.output[0]], name=f"bias{index}"))
        targets.append(f"linear{index}")
    else:
        if node.op_type == "MatMul" and node.input[1] in initializers:
            node.name = node.name or f"weights{index}"
            targets.append(node.name)
        nodes.append(node)
del model.graph.node[:]
model.graph.node.extend(nodes)
kept = [i for i in model.graph.initializer if i.name not in replaced]
del model.graph.initializer[:]
model.graph.initializer.extend(kept)

with tempfile.TemporaryDirectory() as work:
    work = Path(work)
    onnx.save(
        model,
        str(work / "matmul.onnx"),
        save_as_external_data=True,
        all_tensors_to_one_file=True,
        location="matmul.bin",
    )
    del model
    quantize_dynamic(
        str(work / "matmul.onnx"),
        str(work / "int8.onnx"),
        weight_type=QuantType.QInt8,
        per_channel=True,
        nodes_to_quantize=targets,
        use_external_data_format=True,
        extra_options={"MatMulConstBOnly": True},
    )
    # The quantizer names the weights file after the graph; give both their lasting names.
    graph = onnx.load(str(work / "int8.onnx"), load_external_data=False)
    for tensor in graph.initializer:
        for entry in tensor.external_data:
            if entry.key == "location":
                entry.value = "vision-int8.bin"
    shutil.move(str(work / "int8.onnx.data"), str(folder / "vision-int8.bin"))
    onnx.save(graph, str(folder / "vision-int8.onnx"))

for name in ("vision-int8.onnx", "vision-int8.bin"):
    print(name, f"{os.path.getsize(folder / name) / 1e6:.0f} MB")
