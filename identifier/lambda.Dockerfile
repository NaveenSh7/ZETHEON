# The identifier on AWS Lambda: it runs only while a photo is being named, and is billed only then.
# Build from this folder, with the model downloaded (npm run identifier:setup):
#   docker build --platform linux/amd64 --provenance=false -f lambda.Dockerfile -t zetheon-identifier .
# (Lambda refuses images built without those two options.)
# AWS's Lambda Web Adapter turns Lambda's requests into ordinary web requests, so server.mjs
# runs unchanged. Give the function 5 GB of memory, IDENTIFIER_THREADS=3, IDENTIFIER_KEY set,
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
ENV HOST=127.0.0.1 PORT=8080 NODE_ENV=production \
    AWS_LWA_PORT=8080 AWS_LWA_READINESS_CHECK_PATH=/health
CMD ["node", "server.mjs"]
