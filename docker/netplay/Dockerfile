FROM rust:1.85-slim AS builder

RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates pkg-config libssl-dev \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /src
RUN git clone --depth 1 --branch rust https://github.com/EmulatorJS/EmulatorJS-Netplay.git .
RUN cargo build --release

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates \
  && rm -rf /var/lib/apt/lists/*

COPY --from=builder /src/target/release/rust-socket-server /usr/local/bin/emulatorjs-netplay
EXPOSE 3000
CMD ["/usr/local/bin/emulatorjs-netplay"]
