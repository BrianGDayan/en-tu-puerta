# Imagen mínima: la app no tiene dependencias externas, solo Node.
FROM node:22-alpine
WORKDIR /app
COPY package.json server.js ./
COPY src ./src
COPY public ./public
ENV NODE_ENV=production CONFIAR_PROXY=1 PORT=3000 DATOS_DIR=/datos
RUN mkdir /datos && chown node:node /datos
USER node
EXPOSE 3000
CMD ["node", "--disable-warning=ExperimentalWarning", "server.js"]
