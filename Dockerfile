FROM node:20-alpine

WORKDIR /app

COPY solution/package*.json ./
RUN npm install

COPY solution .
RUN npm run build

ENV NODE_ENV=production
EXPOSE 8080

CMD ["node", "dist/main.js"]
