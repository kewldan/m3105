package bars

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"strconv"
)

// Cipher encrypts the passwords of BARS accounts with AES-256-GCM. The owner's
// id is authenticated, so a password cannot be moved to another user's row.
type Cipher struct{ aead cipher.AEAD }

// NewCipher takes a 32-byte key in hex (openssl rand -hex 32).
func NewCipher(hexKey string) (*Cipher, error) {
	key, err := hex.DecodeString(hexKey)
	if err != nil || len(key) != 32 {
		return nil, errors.New("BARS_KEY is 32 bytes in hex: openssl rand -hex 32")
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	aead, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	return &Cipher{aead: aead}, nil
}

func owner(userID int64) []byte { return []byte("bars:" + strconv.FormatInt(userID, 10)) }

// Seal encrypts the user's password; the random nonce goes first.
func (c *Cipher) Seal(userID int64, password string) ([]byte, error) {
	nonce := make([]byte, c.aead.NonceSize())
	if _, err := rand.Read(nonce); err != nil {
		return nil, err
	}
	return c.aead.Seal(nonce, nonce, []byte(password), owner(userID)), nil
}

// Open decrypts what Seal returned for the same user.
func (c *Cipher) Open(userID int64, sealed []byte) (string, error) {
	n := c.aead.NonceSize()
	if len(sealed) < n {
		return "", errors.New("bars: password is damaged")
	}
	plain, err := c.aead.Open(nil, sealed[:n], sealed[n:], owner(userID))
	if err != nil {
		return "", errors.New("bars: password does not match the key")
	}
	return string(plain), nil
}
