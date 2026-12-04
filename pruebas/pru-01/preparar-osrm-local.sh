#!/bin/sh
set -eu

cd "$(dirname "$0")/../../.env.pg-local/osrm-mapas"
image=ghcr.io/project-osrm/osrm-backend:v6.0.0@sha256:5116c66d814485be70bc7b239be890e4d36f62b1025a2f1c8139c20fa2697309
test -s argentina-latest.osm.pbf
test ! -e casilda-lab.osm.pbf
osmium extract --bbox '-62.55,-34.22,-59.78,-31.88' --strategy smart --set-bounds --output casilda-lab.osm.pbf argentina-latest.osm.pbf
du -h casilda-lab.osm.pbf

run_osrm() {
  podman run --rm --pull=never --network=none --cap-drop=all --security-opt=no-new-privileges --cpus=4 --memory=6g -v "$PWD:/data:rw" "$image" "$@"
}

run_osrm osrm-extract -t 4 -p /opt/car.lua /data/casilda-lab.osm.pbf
run_osrm osrm-partition -t 4 /data/casilda-lab.osrm
run_osrm osrm-customize -t 4 /data/casilda-lab.osrm
du -ch casilda-lab.osrm* | tail -1

podman run -d --name alberdi-osrm-lab --pull=never --network=host --cap-drop=all --security-opt=no-new-privileges --cpus=4 --memory=6g -v "$PWD:/data:ro" "$image" osrm-routed --algorithm mld -t 4 --ip 127.0.0.1 --port 5000 /data/casilda-lab.osrm
ss -ltn 'sport = :5000'
