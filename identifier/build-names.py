"""
Writes model/names.bin: one row of 1,024 numbers for each species in
model/species.json, followed by rows for things that aren't wildlife. The
identifier compares a photo's numbers with these.

Most rows come from the table published with BioCLIP 2.5. It has no reptiles and
uses some outdated names, so the rest are made here with the model's text half.

    pip install numpy torch open_clip_torch
    python identifier/build-names.py

This downloads about 4.7 GB into identifier/.cache, which can be deleted afterwards.
"""

import json
import urllib.request
from pathlib import Path

import numpy as np
import open_clip
import torch
from open_clip.transformer import TextTransformer

HERE = Path(__file__).parent
CACHE = HERE / ".cache"
HUB = "https://huggingface.co"
MODEL = f"{HUB}/imageomics/bioclip-2.5-vith14/resolve/6e3d04e3d6522012c88181085c5ae666e14c45cd/open_clip_model.safetensors"
TABLE = f"{HUB}/datasets/imageomics/TreeOfLife-200M/resolve/5f2dc493b3dc0e544438a04038ab15faa646b749/embeddings/txt_emb_bioclip-2.5-vith14"

# Rows made here score a photo of the same species this much higher than published
# ones do (measured on species that have both), so it is taken off again.
OWN_ROW_BONUS = 0.0081

# Pets and farm animals are always made here, because their published rows are weak.
# iNaturalist calls dogs Canis familiaris, but under that name the model sees a
# wolf: it named 1 of 45 dogs in India correctly, and 41 under this older name. The
# cost is that it now calls many wolves dogs: 8 of 25 were right, down from 17.
KEPT_ANIMALS = {
    "Canis familiaris": "Canis lupus familiaris",
    "Felis catus": "Felis catus",
    "Bos taurus": "Bos taurus",
    "Bubalus bubalis": "Bubalus bubalis",
    "Capra hircus": "Capra hircus",
    "Ovis aries": "Ovis aries",
    "Equus caballus": "Equus caballus",
    "Equus asinus": "Equus asinus",
}

NOT_WILDLIFE = [
    *("Homo sapiens with common name Human", "a person", "a man", "a woman", "a child"),
    *("a group of people", "a hand", "a face", "a building", "a room", "furniture", "a car"),
    *("a road", "food on a plate", "a drink", "a screen", "a document", "text", "an object"),
    *("a tool", "clothes", "a landscape", "the sky", "the sea", "mountains", "rocks", "sand"),
    *("a city", "a bridge", "a boat", "a toy", "a machine", "a wall", "the night sky", "water"),
]


def download(url, name, first=0, last=None):
    target = CACHE / name
    if target.exists():
        return target
    CACHE.mkdir(exist_ok=True)
    partial = target.with_suffix(".partial")
    position = partial.stat().st_size if partial.exists() else 0
    end = "" if last is None else last
    request = urllib.request.Request(url, headers={"Range": f"bytes={first + position}-{end}"})
    print(f"Downloading {name}")
    with urllib.request.urlopen(request) as response, partial.open("ab") as file:
        while chunk := response.read(1 << 22):
            file.write(chunk)
    partial.rename(target)
    return target


def load_text_half():
    size = int.from_bytes(download(MODEL, "size.bin", 0, 7).read_bytes(), "little")
    header = json.loads(download(MODEL, "header.json", 8, 7 + size).read_bytes())
    parts = {
        name: tensor
        for name, tensor in header.items()
        if not name.startswith("visual.")
        and name not in ("__metadata__", "logit_scale", "logit_bias", "attn_mask")
    }
    end = max(tensor["data_offsets"][1] for tensor in parts.values())
    weights = np.memmap(
        download(MODEL, "text.bin", 8 + size, 7 + size + end), dtype=np.uint8, mode="c"
    )
    state = {
        name: torch.frombuffer(weights[slice(*tensor["data_offsets"])].data, dtype=torch.float32)
        .reshape(tensor["shape"])
        for name, tensor in parts.items()
    }
    with torch.device("meta"):
        model = TextTransformer(
            context_length=77, vocab_size=49408, width=1024, heads=16, layers=24, output_dim=1024
        )
    missing, unexpected = model.load_state_dict(state, strict=False, assign=True)
    assert set(missing) <= {"attn_mask"} and not unexpected, (missing, unexpected)
    model.attn_mask = torch.full((77, 77), float("-inf")).triu_(1)
    return model.eval()


@torch.inference_mode()
def encode(model, texts):
    tokens = open_clip.get_tokenizer("ViT-H-14")(texts)
    ends = tokens.argmax(1)
    length = int(ends.max()) + 1  # Nothing after the last word affects the result.
    x = model.token_embedding(tokens[:, :length]) + model.positional_embedding[:length]
    x = model.transformer(x, attn_mask=model.attn_mask[:length, :length])
    x = model.ln_final(x)[torch.arange(len(texts)), ends] @ model.text_projection
    return (x / x.norm(dim=-1, keepdim=True)).numpy()


species = json.loads((HERE / "model" / "species.json").read_text(encoding="utf8"))
names, common = species["names"], species["common"]
rows = np.zeros((len(names) + len(NOT_WILDLIFE), 1024), np.float32)
bias = np.zeros(len(rows), np.float32)

published = json.loads(download(f"{TABLE}.json", "published.json").read_text(encoding="utf8"))
column = {}
for index, (taxonomy, _) in enumerate(published):
    column.setdefault(f"{taxonomy[5]} {taxonomy[6]}".strip(), index)
found = [
    row for row, name in enumerate(names) if name in column and name not in KEPT_ANIMALS
]
table = np.load(download(f"{TABLE}.npy", "published.npy"), mmap_mode="r")
wanted = np.array([column[names[row]] for row in found])
order = np.argsort(wanted)
for number in range(1024):
    rows[np.array(found)[order], number] = table[number][wanted[order]]
print(f"{len(found)} of {len(names)} rows come from the published table")

model = load_text_half()
left = sorted(set(range(len(names))) - set(found), key=lambda row: len(names[row]))
for start in range(0, len(left), 32):
    batch = left[start : start + 32]
    rows[batch] = encode(
        model,
        [
            f"a photo of {KEPT_ANIMALS.get(names[row], names[row])}"
            + (f" with common name {common[row]}." if common[row] else ".")
            for row in batch
        ],
    )
    if start % 1024 == 0:
        print(f"Made {start} of {len(left)} missing rows", flush=True)
bias[left] = -OWN_ROW_BONUS
rows[len(names) :] = encode(model, [f"a photo of {thing}." for thing in NOT_WILDLIFE])

# One byte per number is plenty for comparing directions, and a quarter of the size.
rows /= np.linalg.norm(rows, axis=1, keepdims=True)
scale = np.abs(rows).max(axis=1) / 127
packed = np.rint(rows / scale[:, None]).astype(np.int8)
target = HERE / "model" / "names.bin"
with target.open("wb") as file:
    file.write(scale.astype("<f4").tobytes())
    file.write(bias.astype("<f4").tobytes())
    file.write(packed.tobytes())
print(f"Wrote {target} ({target.stat().st_size / 1e6:.0f} MB, {len(rows)} rows)")
