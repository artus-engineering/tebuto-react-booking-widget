/** Error type of the API when a booking needs a solved captcha (from the third booking per address and day). */
export const CAPTCHA_REQUIRED = 'CaptchaRequired'

const DEFAULT_MAX_NUMBER = 50_000
const HASHES_PER_BATCH = 500

type CaptchaChallenge = {
    algorithm: string
    challenge: string
    maxnumber?: number
    salt: string
    signature: string
}

async function hashHex(algorithm: string, text: string): Promise<string> {
    const digest = await crypto.subtle.digest(algorithm, new TextEncoder().encode(text))
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
}

async function findNumber({ algorithm, challenge, maxnumber = DEFAULT_MAX_NUMBER, salt }: CaptchaChallenge): Promise<number> {
    for (let start = 0; start <= maxnumber; start += HASHES_PER_BATCH) {
        const numbers = Array.from({ length: Math.min(HASHES_PER_BATCH, maxnumber - start + 1) }, (_, index) => start + index)
        const hashes = await Promise.all(numbers.map(number => hashHex(algorithm, `${salt}${number}`)))
        const index = hashes.indexOf(challenge)
        if (index !== -1) return numbers[index]
    }
    throw new Error('Captcha could not be solved')
}

/**
 * Loads an Altcha challenge and solves it in the background. Visitors have nothing to do.
 * A challenge expires after one minute and its solution is valid once, so solve it right before booking.
 */
export async function solveCaptcha(challengeUrl: string): Promise<string> {
    const response = await fetch(challengeUrl)
    if (!response.ok) {
        throw new Error(`Failed to load captcha: ${response.statusText || response.status}`)
    }
    const captcha = (await response.json()) as CaptchaChallenge
    const { algorithm, challenge, salt, signature } = captcha
    const number = await findNumber(captcha)
    return btoa(JSON.stringify({ algorithm, challenge, number, salt, signature }))
}
