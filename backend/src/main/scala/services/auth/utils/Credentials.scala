package services.auth.utils

import java.nio.charset.StandardCharsets
import java.security.{MessageDigest, SecureRandom}
import java.util.{Base64, Locale}
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.PBEKeySpec

object Credentials:
  private val random = new SecureRandom()
  private val base64 = Base64.getUrlEncoder.withoutPadding()

  private[auth] def normalizedUsername(username: String): String =
    username.trim.toLowerCase(Locale.ROOT)

  private[auth] def randomSecret(length: Int): String =
    val bytes = new Array[Byte](length)
    random.nextBytes(bytes)
    base64.encodeToString(bytes)

  private[auth] def passwordHash(password: String, salt: String): String =
    val spec = new PBEKeySpec(
      password.toCharArray, Base64.getUrlDecoder.decode(salt), 120000, 256
    )
    try base64.encodeToString(SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded)
    finally spec.clearPassword()

  private[auth] def passwordMatches(password: String, salt: String, expected: String): Boolean =
    MessageDigest.isEqual(
      passwordHash(password, salt).getBytes(StandardCharsets.US_ASCII),
      expected.getBytes(StandardCharsets.US_ASCII)
    )

  private[auth] def tokenHash(token: String): String =
    base64.encodeToString(MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8)))
