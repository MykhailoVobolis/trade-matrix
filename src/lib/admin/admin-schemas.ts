import { z } from "zod";

export const allowedEmailSchema = z.email("Enter a valid email address.");

export const accessTermValueSchema = z
  .number()
  .int("Enter a whole number.")
  .positive("Enter a positive number.")
  .max(Number.MAX_SAFE_INTEGER, "Enter a value within the safe integer range.");
