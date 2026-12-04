FROM node:22-bookworm-slim
# LibreOffice convertit les PowerPoint en PDF en conservant leur mise en page.
RUN apt-get update \
 && apt-get install -y --no-install-recommends libreoffice-impress fonts-dejavu fonts-liberation fonts-crosextra-carlito \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
ENV NODE_ENV=production PORT=3000 DATA_DIR=/data
VOLUME /data
EXPOSE 3000
# L'application tourne en root dans le conteneur : les disques persistants (Render, volumes Docker)
# sont créés par root et doivent rester accessibles en écriture.
CMD ["node", "--no-warnings", "server.js"]
