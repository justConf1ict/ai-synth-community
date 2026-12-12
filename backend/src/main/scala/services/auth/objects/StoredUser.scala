package services.auth.objects

/** Database credentials stay inside authentication. Only AuthResponse has wire codecs. */
final case class StoredUser(id: UserId, username: String, passwordSalt: String, passwordHash: String)
