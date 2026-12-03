FROM node:20-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npx tsc
RUN npm prune --omit=dev
EXPOSE 3001
CMD ["node", "dist/api/server.js"]
