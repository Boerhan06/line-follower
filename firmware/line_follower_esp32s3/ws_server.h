#pragma once
#include <Arduino.h>
#include <WiFi.h>

// ============================================================================
// Lightweight Non-Blocking RFC 6455 WebSocket Server (Port 81)
// 100% bebas dependensi eksternal & kompatibel ESP32 Core 2.x / 3.x / 4.x.
// ============================================================================

namespace ws_util {
  inline uint32_t rol32(uint32_t v, int bits) { return (v << bits) | (v >> (32 - bits)); }

  inline void sha1(const uint8_t* data, size_t len, uint8_t out[20]) {
    uint32_t h0 = 0x67452301, h1 = 0xEFCDAB89, h2 = 0x98BADCFE, h3 = 0x10325476, h4 = 0xC3D2E1F0;
    uint64_t bitLen = (uint64_t)len * 8ULL;
    size_t paddedLen = ((len + 9 + 63) / 64) * 64;
    uint8_t msg[128];
    if (paddedLen > sizeof(msg)) paddedLen = sizeof(msg);
    memset(msg, 0, paddedLen);
    memcpy(msg, data, min(len, paddedLen - 9));
    msg[len] = 0x80;
    for (int i = 0; i < 8; i++) {
      msg[paddedLen - 1 - i] = (uint8_t)((bitLen >> (i * 8)) & 0xFF);
    }

    for (size_t off = 0; off < paddedLen; off += 64) {
      uint32_t w[80];
      for (int i = 0; i < 16; i++) {
        w[i] = ((uint32_t)msg[off + i * 4] << 24) | ((uint32_t)msg[off + i * 4 + 1] << 16) |
               ((uint32_t)msg[off + i * 4 + 2] << 8) | (uint32_t)msg[off + i * 4 + 3];
      }
      for (int i = 16; i < 80; i++) {
        w[i] = rol32(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
      }
      uint32_t a = h0, b = h1, c = h2, d = h3, e = h4;
      for (int i = 0; i < 80; i++) {
        uint32_t f, k;
        if (i < 20)      { f = (b & c) | ((~b) & d); k = 0x5A827999; }
        else if (i < 40) { f = b ^ c ^ d;            k = 0x6ED9EBA1; }
        else if (i < 60) { f = (b & c) | (b & d) | (c & d); k = 0x8F1BBCDC; }
        else             { f = b ^ c ^ d;            k = 0xCA62C1D6; }
        uint32_t tmp = rol32(a, 5) + f + e + k + w[i];
        e = d; d = c; c = rol32(b, 30); b = a; a = tmp;
      }
      h0 += a; h1 += b; h2 += c; h3 += d; h4 += e;
    }
    uint32_t hs[5] = {h0, h1, h2, h3, h4};
    for (int i = 0; i < 5; i++) {
      out[i * 4 + 0] = (uint8_t)((hs[i] >> 24) & 0xFF);
      out[i * 4 + 1] = (uint8_t)((hs[i] >> 16) & 0xFF);
      out[i * 4 + 2] = (uint8_t)((hs[i] >> 8) & 0xFF);
      out[i * 4 + 3] = (uint8_t)(hs[i] & 0xFF);
    }
  }

  inline String base64Encode(const uint8_t* data, size_t len) {
    static const char tbl[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    String out;
    out.reserve(((len + 2) / 3) * 4);
    for (size_t i = 0; i < len; i += 3) {
      uint32_t v = ((uint32_t)data[i]) << 16;
      if (i + 1 < len) v |= ((uint32_t)data[i + 1]) << 8;
      if (i + 2 < len) v |= (uint32_t)data[i + 2];
      out += tbl[(v >> 18) & 0x3F];
      out += tbl[(v >> 12) & 0x3F];
      out += (i + 1 < len) ? tbl[(v >> 6) & 0x3F] : '=';
      out += (i + 2 < len) ? tbl[v & 0x3F] : '=';
    }
    return out;
  }
}

class SimpleWSServer {
public:
  using MessageHandler = void (*)(const String& msg);

  explicit SimpleWSServer(uint16_t port = 81) : server_(port) {}

  void begin() {
    server_.begin();
    server_.setNoDelay(true);
  }

  void onMessage(MessageHandler cb) { onMessage_ = cb; }

  bool hasClient() {
    return client_ && client_.connected() && handshakeDone_;
  }

  void sendText(const String& payload) {
    if (!hasClient()) return;
    const size_t len = payload.length();
    uint8_t header[4];
    size_t hLen = 0;
    header[0] = 0x81; // FIN + Text frame

    if (len < 126) {
      header[1] = (uint8_t)len;
      hLen = 2;
    } else if (len <= 65535) {
      header[1] = 126;
      header[2] = (uint8_t)((len >> 8) & 0xFF);
      header[3] = (uint8_t)(len & 0xFF);
      hLen = 4;
    } else {
      return;
    }

    if (client_.write(header, hLen) != hLen ||
        client_.write((const uint8_t*)payload.c_str(), len) != len) {
      closeClient();
    }
  }

  void poll() {
    // Terima koneksi baru (ganti klien lama jika sudah mati atau ada koneksi baru)
    WiFiClient incoming = server_.accept();
    if (incoming) {
      closeClient();
      client_ = incoming;
      client_.setNoDelay(true);
      handshakeDone_ = false;
      handshakeBuf_ = "";
      connectedAt_ = millis();
    }

    if (!client_) return;
    if (!client_.connected()) {
      closeClient();
      return;
    }

    if (!handshakeDone_) {
      handleHandshake();
      return;
    }

    handleIncomingFrames();
  }

private:
  WiFiServer server_;
  WiFiClient client_;
  MessageHandler onMessage_ = nullptr;
  bool handshakeDone_ = false;
  String handshakeBuf_;
  unsigned long connectedAt_ = 0;

  void closeClient() {
    if (client_) {
      client_.stop();
    }
    handshakeDone_ = false;
    handshakeBuf_ = "";
  }

  void handleHandshake() {
    while (client_.available()) {
      char c = (char)client_.read();
      handshakeBuf_ += c;
      if (handshakeBuf_.length() > 1536) {
        closeClient();
        return;
      }
      if (handshakeBuf_.endsWith("\r\n\r\n")) {
        int keyIdx = handshakeBuf_.indexOf("Sec-WebSocket-Key:");
        if (keyIdx < 0) keyIdx = handshakeBuf_.indexOf("sec-websocket-key:");
        if (keyIdx < 0) {
          closeClient();
          return;
        }
        int lineEnd = handshakeBuf_.indexOf("\r\n", keyIdx);
        String key = handshakeBuf_.substring(keyIdx + 18, lineEnd);
        key.trim();

        String acceptSrc = key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
        uint8_t sha1Out[20];
        ws_util::sha1((const uint8_t*)acceptSrc.c_str(), acceptSrc.length(), sha1Out);
        String b64Accept = ws_util::base64Encode(sha1Out, 20);

        String resp =
          "HTTP/1.1 101 Switching Protocols\r\n"
          "Upgrade: websocket\r\n"
          "Connection: Upgrade\r\n"
          "Sec-WebSocket-Accept: " + b64Accept + "\r\n\r\n";

        client_.print(resp);
        handshakeDone_ = true;
        handshakeBuf_ = "";
        return;
      }
    }
    if (millis() - connectedAt_ > 2500) {
      closeClient();
    }
  }

  bool readExact(uint8_t* dst, size_t n, unsigned long timeoutMs = 40) {
    size_t got = 0;
    unsigned long t0 = millis();
    while (got < n) {
      int avail = client_.available();
      if (avail > 0) {
        int r = client_.read(dst + got, min((size_t)avail, n - got));
        if (r > 0) got += (size_t)r;
      } else if (!client_.connected() || (millis() - t0 > timeoutMs)) {
        return false;
      }
    }
    return true;
  }

  void handleIncomingFrames() {
    while (client_.available() >= 2) {
      uint8_t hdr[2];
      if (!readExact(hdr, 2)) {
        closeClient();
        return;
      }

      uint8_t opcode = hdr[0] & 0x0F;
      bool masked = (hdr[1] & 0x80) != 0;
      uint64_t payloadLen = hdr[1] & 0x7F;

      if (payloadLen == 126) {
        uint8_t ext[2];
        if (!readExact(ext, 2)) { closeClient(); return; }
        payloadLen = ((uint16_t)ext[0] << 8) | ext[1];
      } else if (payloadLen == 127 || payloadLen > 1024) {
        closeClient();
        return;
      }

      uint8_t maskKey[4] = {0, 0, 0, 0};
      if (masked && !readExact(maskKey, 4)) {
        closeClient();
        return;
      }

      uint8_t buf[1025];
      if (payloadLen > 0 && !readExact(buf, (size_t)payloadLen)) {
        closeClient();
        return;
      }

      if (masked) {
        for (size_t i = 0; i < (size_t)payloadLen; i++) {
          buf[i] ^= maskKey[i & 3];
        }
      }
      buf[payloadLen] = '\0';

      if (opcode == 0x08) {
        // Close frame
        uint8_t closeResp[2] = {0x88, 0x00};
        client_.write(closeResp, 2);
        closeClient();
        return;
      } else if (opcode == 0x09) {
        // Ping -> Pong
        uint8_t pongHdr[2] = {0x8A, (uint8_t)min((uint64_t)125, payloadLen)};
        client_.write(pongHdr, 2);
        if (payloadLen > 0) client_.write(buf, (size_t)min((uint64_t)125, payloadLen));
      } else if (opcode == 0x01 && onMessage_) {
        onMessage_(String((const char*)buf));
      }
    }
  }
};
