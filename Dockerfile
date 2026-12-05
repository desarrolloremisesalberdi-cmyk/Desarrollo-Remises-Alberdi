FROM ghcr.io/project-osrm/osrm-backend@sha256:5116c66d814485be70bc7b239be890e4d36f62b1025a2f1c8139c20fa2697309
RUN apk add --no-cache nodejs npm ca-certificates
WORKDIR /app
COPY backend/package*.json ./backend/
RUN cd backend && npm ci --omit=dev
COPY index.html ./
COPY backend/ ./backend/
ENV NODE_EXTRA_CA_CERTS=/app/backend/certificates/supabase-root-ca.crt
RUN mkdir /opt/alberdi-routing && cat backend/routing-data/casilda-osrm-v6.part* > /tmp/casilda-osrm.tar.gz && echo "8b29d29a01d907091e556282edb67ebaf462dce45f3829ac278fb9d6b8ed7009  /tmp/casilda-osrm.tar.gz" | sha256sum -c - && tar -xzf /tmp/casilda-osrm.tar.gz -C /opt/alberdi-routing && rm /tmp/casilda-osrm.tar.gz
ENV ALBERDI_OSRM_ORIGIN=http://127.0.0.1:5000
USER nobody
CMD ["node", "backend/start-with-routing.js"]
