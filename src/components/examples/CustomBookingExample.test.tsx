import { fireEvent, render, screen } from '@testing-library/react'
import { CustomBookingExample } from './CustomBookingExample'

const therapistUUID = '9fddab56-5dd5-4bc4-b1bd-3b1d52eb952f'
const start = new Date()
start.setDate(start.getDate() + 1)
start.setHours(10, 0, 0, 0)

const slot = {
    title: 'Erstgespräch',
    start: start.toISOString(),
    end: new Date(start.getTime() + 50 * 60_000).toISOString(),
    location: 'onsite',
    price: '80.00',
    eventRuleId: 1,
    eventCategoryId: 2
}

function mockApi(requirements: object, settings?: object) {
    globalThis.fetch = jest.fn(async (url: string) => {
        const path = new URL(url).pathname
        let body: unknown = {}
        if (path.startsWith('/therapists/')) body = { name: 'Dr. Maria Müller', settings }
        else if (path.endsWith('/claim')) body = { isAvailable: true, ...requirements }
        else if (path === `/events/${therapistUUID}`) body = { events: [slot] }
        return { ok: true, json: async () => body }
    }) as jest.Mock
}

async function openForm() {
    render(<CustomBookingExample therapistUUID={therapistUUID} />)
    await screen.findByText('Datum wählen')
    fireEvent.click(screen.getAllByRole('button', { name: String(start.getDate()) }).find(button => !(button as HTMLButtonElement).disabled) as HTMLElement)
    fireEvent.click(await screen.findByRole('button', { name: /10:00/ }))
    await screen.findByLabelText('Vorname')
}

const fill = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })

describe('CustomBookingExample', () => {
    it('should ask for the details the practice requires and send them', async () => {
        mockApi({ requirePhoneNumber: true, requireAddress: true, requireBirthdate: true })
        await openForm()

        for (const label of [/Telefonnummer/, 'Geburtsdatum', 'Straße und Hausnummer', 'PLZ', 'Ort', /Ich akzeptiere/]) {
            expect(screen.getByLabelText(label)).toBeRequired()
        }
        fill('Vorname', 'Max')
        fill('Nachname', 'Mustermann')
        fill('E-Mail-Adresse', 'max@example.com')
        fill(/Telefonnummer/, '+49 30 123')
        fill('Geburtsdatum', '1990-05-17')
        fill('Straße und Hausnummer', 'Musterstraße 1')
        fill('PLZ', '10115')
        fill('Ort', 'Berlin')
        fireEvent.click(screen.getByLabelText(/Ich akzeptiere/))
        fireEvent.click(screen.getByRole('button', { name: 'Termin verbindlich buchen' }))

        await screen.findByText('Terminanfrage eingegangen!')
        expect(screen.getByText(/Sobald die Praxis zugesagt hat, folgt eine Bestätigung/)).toBeInTheDocument()
        const [, options] = (globalThis.fetch as jest.Mock).mock.calls.find(([url]) => url.endsWith('/book'))
        expect(JSON.parse(options.body)).toMatchObject({
            eventCategoryId: 2,
            phoneNumber: '+49 30 123',
            birthdate: '1990-05-17',
            address: { streetAndNumber: 'Musterstraße 1', city: { name: 'Berlin', zip: '10115' } },
            termsAndConditionsConfirmed: true
        })
    })

    it('should not ask for details the practice does not require', async () => {
        mockApi({ requirePhoneNumber: false, requireAddress: false, requireBirthdate: false })
        await openForm()

        expect(screen.getByLabelText(/Telefonnummer/)).not.toBeRequired()
        expect(screen.queryByLabelText('Geburtsdatum')).not.toBeInTheDocument()
        expect(screen.queryByLabelText('Ort')).not.toBeInTheDocument()
    })

    it.each([
        [undefined, 'AGB von Tebuto und die Datenschutzerklärung von Tebuto und willige'],
        [{ termsAndConditionsUrl: 'https://praxis.example/agb', dataPrivacyAgreementUrl: null }, 'Datenschutzerklärung von Tebuto sowie die AGB von Dr. Maria Müller und willige'],
        [{ termsAndConditionsUrl: null, dataPrivacyAgreementUrl: 'https://praxis.example/ds' }, 'AGB von Tebuto sowie die Datenschutzerklärung von Dr. Maria Müller und willige'],
        [
            { termsAndConditionsUrl: 'https://praxis.example/agb', dataPrivacyAgreementUrl: 'https://praxis.example/ds' },
            'AGB von Tebuto sowie die AGB und die Datenschutzerklärung von Dr. Maria Müller und willige'
        ]
    ])('should link the documents of the practice in the consent (%j)', async (settings, text) => {
        mockApi({}, settings)
        await openForm()

        const label = screen.getByLabelText(/Ich akzeptiere/).closest('label') as HTMLElement
        expect(label.textContent).toContain(text)
        const links = Array.from(label.querySelectorAll('a'), a => a.href)
        for (const url of Object.values(settings ?? {}).filter(Boolean)) expect(links).toContain(url)
    })
})
