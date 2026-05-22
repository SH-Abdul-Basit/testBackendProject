FROM ubuntu:latest

WORKDIR /app

COPY server.js .

COPY package.json .

COPY views ./views

COPY public ./public

ENV DEBIAN_FRONTEND=noninteractive

RUN apt-get update

# RUN apt-get install -y curl

RUN apt-get install -y ca-certificates curl gnupg && \
    curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key | gpg --dearmor -o /etc/apt/keyrings/nodesource.gpg && \
    echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_24.x nodistro main" | tee /etc/apt/sources.list.d/nodesource.list && \
    apt-get update && apt-get install -y nodejs

RUN rm -rf /var/lib/apt/lists/*

# RUN curl -fsSL https://deb.nodesource.com/setup_24.14 | sudo -E bash -

# RUN curl -fsSL https://raw.githubusercontent.com/nvm-sh/nvm/v0.39.7/install.sh | bash nvm install 24

EXPOSE 3000

# RUN apt-get install -y nodejs

CMD ["sh", "-c", "npm install && npm run dev"]

