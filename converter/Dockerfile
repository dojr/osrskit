FROM node:24-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY converter.js ./
USER node
CMD ["node", "converter.js"]
