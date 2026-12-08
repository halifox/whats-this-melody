import { z } from "zod"

export const ipAddressSchema = z.union([z.ipv4(), z.ipv6()])
