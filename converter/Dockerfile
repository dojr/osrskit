FROM node:24-slim
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/package.json
COPY converter/package.json converter/package.json
RUN npm ci --omit=dev --workspace osrskit-converter
COPY converter/converter.js converter/converter.js
USER node
CMD ["node", "converter/converter.js"]
