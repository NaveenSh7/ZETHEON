# The identifier on its own, for Google Cloud Run or any other container host.
# Build from this folder:  docker build -t zetheon-identifier identifier
# It needs 4 GB of memory. Set IDENTIFIER_KEY to the same secret here and on the website.
FROM node:22-slim
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY setup.mjs ./
RUN node setup.mjs
COPY model.mjs server.mjs ./
COPY model/vision.onnx model/species.json model/names.bin ./model/
ENV HOST=0.0.0.0 PORT=8080 NODE_ENV=production
USER node
CMD ["node", "server.mjs"]
