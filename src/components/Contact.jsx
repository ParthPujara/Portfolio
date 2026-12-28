import { useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { CONTACT } from '../content.js'
import { foldUp, launch, openAgain } from './mail.js'

const FIELDS = [
  { name: 'name', label: 'Your name', missing: 'Add your name', autoComplete: 'name' },
  {
    name: 'email',
    type: 'email',
    label: 'Your email',
    missing: 'Add your email',
    wrong: 'Check your email',
    autoComplete: 'email',
  },
  { name: 'message', label: 'Your message', missing: 'Write a message', long: true },
]

/** Sends the letter to the address in content.js. Rejects if it did not arrive. */
async function deliver(letter) {
  if (!CONTACT.endpoint) {
    if (import.meta.env.DEV) return
    throw new Error('CONTACT.endpoint in src/content.js is empty')
  }
  const response = await fetch(CONTACT.endpoint, {
    method: 'POST',
    headers: { Accept: 'application/json' },
    body: letter,
    signal: AbortSignal.timeout(15000),
  })
  if (!response.ok) throw new Error(`The form service answered ${response.status}`)
}

// He follows along while the form is filled in, see updateHead in Character.jsx
function setReading(reader, isReading) {
  reader.reading = isReading ? 1 : 0
}

function nod(reader) {
  reader.nod = 1
}

/** Finds the first problem of every field, using the browser's own checks. */
function findErrors(form) {
  const errors = {}
  for (const { name, missing, wrong } of FIELDS) {
    const field = form.elements[name]
    if (!field.value.trim()) errors[name] = missing
    else if (!field.validity.valid) errors[name] = wrong
  }
  return errors
}

function Field({ field, error, onInput }) {
  const { name, label, type = 'text', long, autoComplete } = field
  const Input = long ? 'textarea' : 'input'
  return (
    <div className={`field field-${name}`}>
      <label htmlFor={`contact-${name}`} className={error ? 'visually-hidden' : undefined}>
        {label}
      </label>
      {error && (
        <span id={`contact-${name}-error`} className="field-error">
          {error}
        </span>
      )}
      <Input
        id={`contact-${name}`}
        name={name}
        type={long ? undefined : type}
        autoComplete={autoComplete}
        required
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `contact-${name}-error` : undefined}
        onInput={onInput}
      />
    </div>
  )
}

/**
 * The form is a letter. He throws it in as a paper plane, and when it is sent it folds up and flies away again.
 * Journey.jsx shows and hides it, PaperPlane.jsx draws the paper while it moves.
 */
export default function Contact({ pose }) {
  const form = useRef(null)
  const thanks = useRef(null)
  const [status, setStatus] = useState('writing') // writing, sending or sent
  const [errors, setErrors] = useState({})
  const [notice, setNotice] = useState('')
  const [sender, setSender] = useState('')

  // Keeps the keyboard in the right place, but never pulls back someone who has scrolled away
  const focus = (element) => {
    if (pose.current.ink === 1) element.focus({ preventScroll: true })
  }

  const submit = async (event) => {
    event.preventDefault()
    if (status !== 'writing') return
    const problems = findErrors(form.current)
    setErrors(problems)
    setNotice('')
    const [first] = Object.keys(problems)
    if (first) {
      form.current.elements[first].focus()
      return
    }

    const { mail, still } = pose.current
    const letter = new FormData(form.current)
    const delivery = deliver(letter).then(
      () => true,
      (error) => {
        console.error('Letter not sent:', error)
        return false
      },
    )
    setStatus('sending')
    await foldUp(mail, still)
    if (await delivery) {
      await launch(mail, still)
      form.current.reset()
      flushSync(() => {
        setSender(letter.get('name').trim())
        setStatus('sent')
      })
      focus(thanks.current)
    } else {
      await openAgain(mail, still)
      flushSync(() => {
        setNotice(CONTACT.failed)
        setStatus('writing')
      })
      focus(form.current.elements.send)
    }
  }

  const writeAnother = async () => {
    const { mail, still } = pose.current
    setStatus('sending')
    await openAgain(mail, still, 0)
    flushSync(() => setStatus('writing'))
    focus(form.current.elements.name)
  }

  // Reached with the Tab key from further up the page: go to where the letter lies open
  const reveal = () => {
    if (pose.current.ink < 1) window.scrollTo(0, document.documentElement.scrollHeight)
  }

  return (
    <section className="contact" aria-labelledby="contact-title" onFocus={reveal}>
      <div className="contact-intro">
        <h2 id="contact-title">{CONTACT.title}</h2>
        <p>{CONTACT.lead}</p>
      </div>
      <div className="desk">
        <form
          ref={form}
          className="letter"
          noValidate
          onSubmit={submit}
          onFocus={() => setReading(pose.current.reader, true)}
          onBlur={() => setReading(pose.current.reader, false)}
        >
          <fieldset className="letter-ink" disabled={status !== 'writing'}>
            {FIELDS.map((field) => (
              <Field
                key={field.name}
                field={field}
                error={errors[field.name]}
                onInput={() => {
                  nod(pose.current.reader)
                  if (errors[field.name]) setErrors({ ...errors, [field.name]: undefined })
                }}
              />
            ))}
            <div className="letter-foot">
              <p role="status">{notice}</p>
              <button type="submit" name="send">
                {CONTACT.send}
              </button>
            </div>
          </fieldset>
        </form>
        <div className="sent" hidden={status !== 'sent'}>
          <p ref={thanks} className="sent-title" tabIndex={-1}>
            {CONTACT.sent(sender)}
          </p>
          <p>{CONTACT.sentNote}</p>
          {import.meta.env.DEV && !CONTACT.endpoint && (
            <p className="sent-preview">
              Preview only: nothing was delivered. Set CONTACT.endpoint in src/content.js to receive letters.
            </p>
          )}
          <button type="button" onClick={writeAnother}>
            {CONTACT.again}
          </button>
        </div>
      </div>
    </section>
  )
}
