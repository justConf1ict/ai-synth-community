package services.system

final case class DatabaseConfig(
  host: String,
  port: Int,
  databaseName: String,
  user: String,
  password: String,
  maxPoolSize: Int,
  connectionTimeoutMs: Long
):
  def url: String = s"jdbc:postgresql://$host:$port/$databaseName"

object DatabaseConfig:
  val default: DatabaseConfig = DatabaseConfig(
    host = sys.env.getOrElse("DB_HOST", "127.0.0.1"),
    port = sys.env.get("DB_PORT").map(_.toInt).getOrElse(5432),
    databaseName = sys.env.getOrElse("DB_NAME", "synth_studio"),
    user = sys.env.getOrElse("DB_USER", "db"),
    password = sys.env.getOrElse("DB_PASSWORD", ""),
    maxPoolSize = sys.env.get("DB_MAX_POOL_SIZE").map(_.toInt).getOrElse(10),
    connectionTimeoutMs = sys.env.get("DB_CONNECTION_TIMEOUT_MS").map(_.toLong).getOrElse(3000L)
  )
