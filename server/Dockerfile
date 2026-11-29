FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY src ./src
ENV HOST=0.0.0.0
ENV PORT=2567
ENV DATA_DIR=/data/worlds
EXPOSE 2567
VOLUME ["/data"]
CMD ["npm", "start"]
