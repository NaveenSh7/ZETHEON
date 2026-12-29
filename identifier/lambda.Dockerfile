# Not used now: the identifier runs on the server with the 8-bit model (identifier/Dockerfile).
# Lambda took over two minutes to read this 2.5 GB model when starting. Kept because the image
# built from it is archived in ECR as zetheon-identifier:full-model-2026-12-30.
#
# The identifier on AWS Lambda: it runs only while a photo is being named, and is billed only then.
# Build from this folder, with the model downloaded (npm run identifier:setup):
#   docker build --platform linux/amd64 --provenance=false -f lambda.Dockerfile -t zetheon-identifier .
# (Lambda refuses images built without those two options.)
# AWS's Lambda Web Adapter turns Lambda's requests into ordinary web requests, so server.mjs
# runs unchanged. Give the function 3008 MB of memory, IDENTIFIER_THREADS=2, IDENTIFIER_KEY set,
# and a timeout of 2 minutes.
FROM public.ecr.aws/awsguru/aws-lambda-adapter:0.9.1 AS adapter

FROM node:22-slim
COPY --from=adapter /lambda-adapter /opt/extensions/lambda-adapter
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund && \
    # Lambda runs Linux on Intel/AMD without a graphics card: the rest is half a gigabyte to upload.
    cd node_modules/onnxruntime-node/bin/napi-v6 && \
    rm -rf darwin win32 linux/arm64 linux/x64/libonnxruntime_providers_cuda.so \
      linux/x64/libonnxruntime_providers_tensorrt.so
COPY model.mjs server.mjs ./
# The model file already on this computer, rather than downloading 2.5 GB again.
COPY model/vision.onnx model/vision.bin model/species.json model/names.bin ./model/
# UV_THREADPOOL_SIZE: room for the 8 reads side by side that load the model file quickly.
ENV HOST=127.0.0.1 PORT=8080 NODE_ENV=production UV_THREADPOOL_SIZE=8 \
    AWS_LWA_PORT=8080 AWS_LWA_READINESS_CHECK_PATH=/health
CMD ["node", "server.mjs"]
