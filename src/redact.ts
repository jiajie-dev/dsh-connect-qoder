/**
 * 唯一的上游文本脱敏实现（Host / CLI / 探针 / 浏览器路由共用）。
 *
 * 此前 `probe.ts`、`web-status.ts`（两处）与 `bin.ts` 各写了一份，彼此漏掉
 * 不同的形态（裸 `pt-` 凭据、裸 `eyJ` 段、`key=secret`）。这类实现必须只有
 * 一份，否则「A 处挡住了、B 处把密钥写进日志」只是时间问题。
 *
 * 顺序有讲究：先抹完整 JWT，再抹 `key=secret`（保留键名方便定位），最后抹
 * 裸凭据；替换串绝不回头引用捕获组（早期实现 `'$1[redacted]'` 等于没脱敏）。
 *
 * @module dsh-connect-qoder/redact
 */

/** 上游文本落盘 / 回传前的长度上限。 */
export const REDACT_LIMIT = 300

export function redactUpstreamText(text: string, limit = REDACT_LIMIT): string {
  return text
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/gu, '[redacted token]')
    .replace(/(\b(?:code|token|refresh_token|access_token)=)[^\s&,]+/giu, '$1[redacted]')
    .replace(/\b(?:pt-|eyJ)[A-Za-z0-9_-]{6,}\b/giu, '[redacted credential]')
    .slice(0, limit)
}

export function redactErrorText(error: unknown, limit = REDACT_LIMIT): string {
  return redactUpstreamText(error instanceof Error ? error.message : String(error), limit)
}
