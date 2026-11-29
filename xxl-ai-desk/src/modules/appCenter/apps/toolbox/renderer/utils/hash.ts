/*
 * 哈希计算纯函数：使用 WebCrypto 计算 SHA 系列摘要。
 * @author xuxueli 2026-11-29
 */

/* 支持的算法（WebCrypto 不提供 MD5） */
export const HASH_ALGORITHMS = ['SHA-1', 'SHA-256', 'SHA-384', 'SHA-512'] as const

/* 哈希算法 */
export type HashAlgorithm = (typeof HASH_ALGORITHMS)[number]

/* 文本 → 十六进制摘要 */
export async function hashText(text: string, algorithm: HashAlgorithm): Promise<string> {
  const digest = await crypto.subtle.digest(algorithm, new TextEncoder().encode(text))
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}
