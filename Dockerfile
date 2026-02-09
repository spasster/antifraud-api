FROM node:20-alpine

RUN apk add --no-cache curl

WORKDIR /app

COPY solution/package*.json ./
RUN npm install

COPY solution .
RUN npm run build

ENV NODE_ENV=production
EXPOSE 8080

CMD ["node", "dist/src/main.js"]
