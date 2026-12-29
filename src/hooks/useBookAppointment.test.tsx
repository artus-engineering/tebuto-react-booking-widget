import { createHash, webcrypto } from 'node:crypto'
import { TextEncoder } from 'node:util'
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import type { ClientInfo, TimeSlot } from '../api-types'
import { TebutoProvider } from './TebutoProvider'
import { useBookAppointment } from './useBookAppointment'

const therapistUUID = '9fddab56-5dd5-4bc4-b1bd-3b1d52eb952f'

const mockSlot: TimeSlot = {
    title: 'Erstgespräch',
    start: '2025-01-15T10:00:00.000Z',
    end: '2025-01-15T10:50:00.000Z',
    location: 'onsite',
    color: '#00b4a9',
    price: '80.00',
    taxRate: '19',
    outageFeeEnabled: false,
    outageFeeHours: 0,
    outageFeePrice: 0,
    eventRuleId: 1,
    eventCategoryId: 1,
    paymentEnabled: false,
    paymentDuringBooking: false,
    therapist: { id: 1, uuid: therapistUUID, name: 'Dr. Maria Müller' }
}

const mockClientInfo: ClientInfo = {
    firstName: 'Max',
    lastName: 'Mustermann',
    email: 'max@example.com',
    phone: '+49 123 456789',
    notes: 'Test booking'
}

function createWrapper() {
    return function Wrapper({ children }: { children: ReactNode }) {
        return <TebutoProvider therapistUUID={therapistUUID}>{children}</TebutoProvider>
    }
}

describe('useBookAppointment', () => {
    beforeEach(() => {
        jest.clearAllMocks()
        globalThis.fetch = jest.fn()
    })

    afterEach(() => {
        jest.restoreAllMocks()
    })

    it('should start with initial state', () => {
        const { result } = renderHook(() => useBookAppointment(), {
            wrapper: createWrapper()
        })

        expect(result.current.isLoading).toBe(false)
        expect(result.current.error).toBeNull()
        expect(result.current.isSuccess).toBe(false)
    })

    it('should submit booking request successfully', async () => {
        ;(globalThis.fetch as jest.Mock).mockResolvedValue({
            ok: true,
            json: async () => ({})
        })

        const { result } = renderHook(() => useBookAppointment(), {
            wrapper: createWrapper()
        })

        let response: boolean | undefined
        await act(async () => {
            response = await result.current.book({
                slot: mockSlot,
                client: mockClientInfo
            })
        })

        expect(response).toBe(true)
        expect(result.current.isLoading).toBe(false)
        expect(result.current.isSuccess).toBe(true)
        expect(result.current.error).toBeNull()
    })

    it('should call API with correct parameters', async () => {
        ;(globalThis.fetch as jest.Mock).mockResolvedValue({
            ok: true,
            json: async () => ({})
        })

        const { result } = renderHook(() => useBookAppointment(), {
            wrapper: createWrapper()
        })

        await act(async () => {
            await result.current.book({
                slot: mockSlot,
                client: mockClientInfo
            })
        })

        expect(globalThis.fetch).toHaveBeenCalledWith(
            `https://api.tebuto.de/events/${therapistUUID}/book`,
            expect.objectContaining({
                method: 'POST',
                headers: { 'Content-Type': 'application/json' }
            })
        )

        const callBody = JSON.parse((globalThis.fetch as jest.Mock).mock.calls[0][1].body)
        expect(callBody).toMatchObject({
            start: mockSlot.start,
            end: mockSlot.end,
            eventRuleId: mockSlot.eventRuleId,
            eventCategoryId: mockSlot.eventCategoryId,
            locationSelection: mockSlot.location,
            firstName: mockClientInfo.firstName,
            lastName: mockClientInfo.lastName,
            email: mockClientInfo.email,
            phoneNumber: mockClientInfo.phone
        })
        expect(callBody.phone).toBeUndefined()
        expect(callBody.address).toBeUndefined()
        expect(callBody.fingerprint).toBeDefined()
    })

    it.each([
        ['flat address', { phone: '+49 30 123', address: { streetAndNumber: 'Musterstraße 1', additionalInformation: '2. OG', zip: '10115', city: 'Berlin' } }],
        ['API format', { phoneNumber: '+49 30 123', address: { streetAndNumber: 'Musterstraße 1', additionalInformation: '2. OG', city: { name: 'Berlin', zip: '10115' } } }]
    ])('should send phone number, address and birthdate in the format of the API (%s)', async (_name, details) => {
        ;(globalThis.fetch as jest.Mock).mockResolvedValue({ ok: true, json: async () => ({}) })
        const { result } = renderHook(() => useBookAppointment(), { wrapper: createWrapper() })

        await act(async () => {
            await result.current.book({ slot: mockSlot, client: { ...mockClientInfo, phone: undefined, birthdate: '1990-05-17', ...details } as ClientInfo })
        })

        expect(JSON.parse((globalThis.fetch as jest.Mock).mock.calls[0][1].body)).toMatchObject({
            phoneNumber: '+49 30 123',
            birthdate: '1990-05-17',
            address: { streetAndNumber: 'Musterstraße 1', additionalInformation: '2. OG', city: { name: 'Berlin', zip: '10115' } }
        })
    })

    it.each([
        [{ statusText: '', status: 400, json: async () => ({ type: 'PhoneNumberRequired' }) }, 'PhoneNumberRequired'],
        [{ statusText: '', status: 502 }, '502']
    ])('should name the reason when the response has no status text', async (response, reason) => {
        ;(globalThis.fetch as jest.Mock).mockResolvedValue({ ok: false, ...response })
        const { result } = renderHook(() => useBookAppointment(), { wrapper: createWrapper() })

        await act(async () => {
            await result.current.book({ slot: mockSlot, client: mockClientInfo })
        })

        expect(result.current.error?.message).toBe(`Booking failed: ${reason}`)
    })

    it('should use custom location selection when provided', async () => {
        ;(globalThis.fetch as jest.Mock).mockResolvedValue({
            ok: true,
            json: async () => ({})
        })

        const { result } = renderHook(() => useBookAppointment(), {
            wrapper: createWrapper()
        })

        await act(async () => {
            await result.current.book({
                slot: { ...mockSlot, location: 'not-fixed' },
                client: mockClientInfo,
                locationSelection: 'virtual'
            })
        })

        const callBody = JSON.parse((globalThis.fetch as jest.Mock).mock.calls[0][1].body)
        expect(callBody.locationSelection).toBe('virtual')
    })

    it('should handle booking errors', async () => {
        ;(globalThis.fetch as jest.Mock).mockResolvedValue({
            ok: false,
            statusText: 'Conflict'
        })

        const { result } = renderHook(() => useBookAppointment(), {
            wrapper: createWrapper()
        })

        let response: boolean | undefined
        await act(async () => {
            response = await result.current.book({
                slot: mockSlot,
                client: mockClientInfo
            })
        })

        expect(response).toBe(false)
        expect(result.current.isSuccess).toBe(false)
        expect(result.current.error).toBeInstanceOf(Error)
        expect(result.current.error?.message).toBe('Booking failed: Conflict')
    })

    it('should handle network errors', async () => {
        ;(globalThis.fetch as jest.Mock).mockRejectedValue(new Error('Network error'))

        const { result } = renderHook(() => useBookAppointment(), {
            wrapper: createWrapper()
        })

        let response: boolean | undefined
        await act(async () => {
            response = await result.current.book({
                slot: mockSlot,
                client: mockClientInfo
            })
        })

        expect(response).toBe(false)
        expect(result.current.error?.message).toBe('Network error')
    })

    it('should reset state', async () => {
        ;(globalThis.fetch as jest.Mock).mockResolvedValue({
            ok: true,
            json: async () => ({})
        })

        const { result } = renderHook(() => useBookAppointment(), {
            wrapper: createWrapper()
        })

        await act(async () => {
            await result.current.book({
                slot: mockSlot,
                client: mockClientInfo
            })
        })

        expect(result.current.isSuccess).toBe(true)

        act(() => {
            result.current.reset()
        })

        expect(result.current.isLoading).toBe(false)
        expect(result.current.isSuccess).toBe(false)
        expect(result.current.error).toBeNull()
    })

    it('should set loading state during booking', async () => {
        let resolvePromise: (value: unknown) => void = () => {}
        ;(globalThis.fetch as jest.Mock).mockImplementation(
            () =>
                new Promise(resolve => {
                    resolvePromise = resolve
                })
        )

        const { result } = renderHook(() => useBookAppointment(), {
            wrapper: createWrapper()
        })

        let bookPromise: Promise<boolean>
        act(() => {
            bookPromise = result.current.book({
                slot: mockSlot,
                client: mockClientInfo
            })
        })

        expect(result.current.isLoading).toBe(true)

        await act(async () => {
            resolvePromise({
                ok: true,
                json: async () => ({})
            })
            await bookPromise
        })

        expect(result.current.isLoading).toBe(false)
    })

    it('should handle booking without optional fields', async () => {
        ;(globalThis.fetch as jest.Mock).mockResolvedValue({
            ok: true,
            json: async () => ({})
        })

        const { result } = renderHook(() => useBookAppointment(), {
            wrapper: createWrapper()
        })

        const minimalClient: ClientInfo = {
            firstName: 'Max',
            lastName: 'Mustermann',
            email: 'max@example.com'
        }

        await act(async () => {
            await result.current.book({
                slot: mockSlot,
                client: minimalClient
            })
        })

        const callBody = JSON.parse((globalThis.fetch as jest.Mock).mock.calls[0][1].body)
        expect(callBody.firstName).toBe('Max')
        expect(callBody.phoneNumber).toBeUndefined()
        expect(callBody.notes).toBeUndefined()
    })

    describe('captcha', () => {
        const salt = '5f2c?expires=1900000000&'
        const challenge = {
            algorithm: 'SHA-512',
            challenge: createHash('sha512').update(`${salt}742`).digest('hex'),
            maxnumber: 1000,
            salt,
            signature: 'signed'
        }
        const captchaRequired = { ok: false, status: 400, statusText: 'Bad Request', json: async () => ({ type: 'CaptchaRequired' }) }
        const booked = { ok: true, json: async () => ({}) }
        const book = async () => {
            const { result } = renderHook(() => useBookAppointment(), { wrapper: createWrapper() })
            let success: boolean | undefined
            await act(async () => {
                success = await result.current.book({ slot: mockSlot, client: { ...mockClientInfo, termsAndConditionsConfirmed: true } })
            })
            return { success, error: result.current.error }
        }
        const bodies = () => (globalThis.fetch as jest.Mock).mock.calls.filter(([url]) => url.endsWith('/book')).map(([, options]) => JSON.parse(options.body))

        beforeEach(() => {
            Object.defineProperty(globalThis.crypto, 'subtle', { configurable: true, value: webcrypto.subtle })
            globalThis.TextEncoder ??= TextEncoder as typeof globalThis.TextEncoder
        })

        it('should not load a challenge when the API does not ask for one', async () => {
            ;(globalThis.fetch as jest.Mock).mockResolvedValue(booked)

            expect((await book()).success).toBe(true)
            expect(globalThis.fetch).toHaveBeenCalledTimes(1)
            expect(bodies()[0]).toMatchObject({ termsAndConditionsConfirmed: true })
            expect(bodies()[0].captcha).toBeUndefined()
        })

        it('should solve the challenge and submit the same booking again', async () => {
            ;(globalThis.fetch as jest.Mock)
                .mockResolvedValueOnce(captchaRequired)
                .mockResolvedValueOnce({ ok: true, json: async () => challenge })
                .mockResolvedValueOnce(booked)

            expect((await book()).success).toBe(true)
            expect((globalThis.fetch as jest.Mock).mock.calls[1][0]).toBe('https://api.tebuto.de/captcha/challenge')
            const [first, second] = bodies()
            const { captcha, ...rest } = second
            expect(rest).toEqual(first)
            expect(JSON.parse(atob(captcha))).toEqual({ algorithm: 'SHA-512', challenge: challenge.challenge, number: 742, salt, signature: 'signed' })
        })

        it('should submit only once more and report the error', async () => {
            ;(globalThis.fetch as jest.Mock)
                .mockResolvedValueOnce(captchaRequired)
                .mockResolvedValueOnce({ ok: true, json: async () => challenge })
                .mockResolvedValue(captchaRequired)

            const { success, error } = await book()
            expect(success).toBe(false)
            expect(error?.message).toBe('Booking failed: CaptchaRequired')
            expect(bodies()).toHaveLength(2)
        })

        it('should report when the challenge cannot be loaded or solved', async () => {
            ;(globalThis.fetch as jest.Mock).mockResolvedValueOnce(captchaRequired).mockResolvedValueOnce({ ok: false, statusText: 'Service Unavailable' })
            expect((await book()).error?.message).toBe('Failed to load captcha: Service Unavailable')
            ;(globalThis.fetch as jest.Mock).mockResolvedValueOnce(captchaRequired).mockResolvedValueOnce({ ok: true, json: async () => ({ ...challenge, maxnumber: 700 }) })
            expect((await book()).error?.message).toBe('Captcha could not be solved')
        })
    })
})
