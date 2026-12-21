# syntax=docker/dockerfile:1
FROM golang:1.27-alpine AS build
WORKDIR /src
COPY go.mod ./
COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/wink .

FROM gcr.io/distroless/static-debian13:nonroot
COPY --from=build /out/wink /wink
ENV ADDR=:8080 MEDIA_DIR=/media
EXPOSE 8080
USER nonroot:nonroot
ENTRYPOINT ["/wink"]
