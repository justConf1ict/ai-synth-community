package services.auth.objects

final case class StoredUser(id: UserId, username: String, passwordSalt: String, passwordHash: String)
