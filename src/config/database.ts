import "reflect-metadata";
import { DataSource } from "typeorm";
import path from "path";

export const AppDataSource = new DataSource({
  type: "better-sqlite3",
  database: path.resolve(__dirname, "../../data/lounge.db"),
  synchronize: true,
  logging: false,
  entities: [
    path.join(__dirname, "../models/**/*.{ts,js}"),
  ],
  migrations: [],
  subscribers: [],
});

export async function initializeDatabase(): Promise<void> {
  try {
    await AppDataSource.initialize();
    console.log("Database connected successfully");
  } catch (error) {
    console.error("Database connection failed:", error);
    throw error;
  }
}
