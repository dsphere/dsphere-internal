FROM node:22-slim AS client-builder
WORKDIR /app/client
COPY client/package.json ./
RUN npm install
COPY client/ ./
ENV NODE_OPTIONS="--max-old-space-size=4096"
RUN npm run build

FROM node:22-slim

WORKDIR /app/server

# Install OpenSSL (required for Prisma) and set timezone
RUN apt-get update -y && apt-get install -y openssl tzdata \
    && ln -sf /usr/share/zoneinfo/Asia/Shanghai /etc/localtime \
    && echo "Asia/Shanghai" > /etc/timezone

ENV TZ=Asia/Shanghai

# Copy server package files
COPY server/package.json ./

# Install server dependencies using npm ci for reproducible builds
RUN npm ci 

# Copy server source code
COPY server/ ./

# Copy compiled client assets to public directory (includes /admin for operation-platform)
COPY --from=client-builder /app/client/dist ./public

# Generate Prisma Client
# We must generate into the default location which is inside node_modules/.prisma/client
# The explicit output in schema.prisma should point to ../node_modules/.prisma/client relative to the schema file
RUN rm -rf node_modules/.prisma/client && npx prisma generate --schema=prisma/schema.prisma

# Expose ports for backend
EXPOSE 8443

# Start production server
CMD ["npm", "start"]
