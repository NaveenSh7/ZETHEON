# The identifier as its own container, with the 8-bit model. On the Lightsail server it runs
# beside the website (deploy/docker-compose.yml) and uses about 0.9 GB of memory.
# Needs model/vision-int8.onnx and model/vision-int8.bin (identifier/make-int8.py, or the copy
# in S3: see deploy/README.md). Build from this folder:
#   docker build -t zetheon-identifier .
FROM node:22-slim
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund && \
    # Linux on Intel/AMD without a graphics card: the rest is half a gigabyte.
    cd node_modules/onnxruntime-node/bin/napi-v6 && \
    rm -rf darwin win32 linux/arm64 linux/x64/libonnxruntime_providers_cuda.so \
      linux/x64/libonnxruntime_providers_tensorrt.so
COPY model.mjs server.mjs ./
COPY model/vision-int8.onnx model/vision-int8.bin model/species.json model/names.bin ./model/
ENV HOST=0.0.0.0 PORT=8787 NODE_ENV=production
USER node
CMD ["node", "server.mjs"]
