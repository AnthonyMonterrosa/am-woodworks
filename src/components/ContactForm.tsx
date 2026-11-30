import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowRight, RefreshCw, X } from 'lucide-react';

type ContactMethod = 'email' | 'phone';
type SubmitState = 'idle' | 'sending' | 'sent';
type ErrorNotice = { title: string; message: string } | null;

const API_BASE_URL = (import.meta.env.PUBLIC_API_BASE_URL ?? '').replace(/\/$/, '');
const API_PATH = `${API_BASE_URL}/api/contact`;
const NETWORK_TIMEOUT_MS = 20_000;
const ERROR_VISIBLE_MS = 10_000;

export default function ContactForm() {
  const [method, setMethod] = useState<ContactMethod>('email');
  const [state, setState] = useState<SubmitState>('idle');
  const [error, setError] = useState<ErrorNotice>(null);
  const [selectedProduct, setSelectedProduct] = useState('');
  const errorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setSelectedProduct(params.get('product') || '');
  }, []);
  useEffect(() => {
    if (!error) return;
    errorRef.current?.focus();
    const timeout = window.setTimeout(() => setError(null), ERROR_VISIBLE_MS);
    return () => window.clearTimeout(timeout);
  }, [error]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state === 'sending') return;
    const form = event.currentTarget;
    const formData = new FormData(form);
    const abortController = new AbortController();
    const timeout = window.setTimeout(() => abortController.abort(), NETWORK_TIMEOUT_MS);
    setError(null);
    setState('sending');
    try {
      const response = await fetch(API_PATH, { method: 'POST', body: formData, signal: abortController.signal });
      if (!response.ok) {
        if (response.status === 429) {
          setError({ title: 'Too many requests', message: 'Please allow a minute before trying to send another inquiry.' });
        } else {
          const body: unknown = await response.json().catch(() => null);
          const logged = typeof body === 'object' && body !== null && 'incidentRecorded' in body && body.incidentRecorded === true;
          setError({
            title: 'We could not complete your request',
            message: logged
              ? 'An error report has been saved for staff review. If your contact details were received, staff will try to follow up. Otherwise, please try the Contact Us form again.'
              : 'We could not confirm your inquiry was received. Please retry here or use the Contact Us page. If we received your details, staff may follow up.',
          });
        }
        setState('idle');
        return;
      }
      // Only a 2xx response confirms the backend accepted and persisted the inquiry.
      form.reset();
      setMethod('email');
      setSelectedProduct('');
      setState('sent');
    } catch {
      setError({
        title: 'Connection error',
        message: 'We could not verify that your request reached AM Woodworks. If it did, staff may contact you. Otherwise, please retry here or on the Contact Us page.',
      });
      setState('idle');
    } finally {
      window.clearTimeout(timeout);
    }
  }

  return <>
    <form className="contact-form" onSubmit={submit} onChange={() => { if (state === 'sent') setState('idle'); }} encType="multipart/form-data" aria-label="Contact AM Woodworks">
      <div className="form-intro">
        <span className="eyebrow dark">SEND AN INQUIRY</span>
        <h2>Tell us about what you have in mind.</h2>
        <p>Only your name, one way to reach you, and a message are required.</p>
      </div>
      {selectedProduct && <div className="field"><label htmlFor="product-interest">Piece you're interested in <span className="optional">(optional)</span></label><input id="product-interest" name="productInterest" value={selectedProduct} readOnly /></div>}
      <div className="field"><label htmlFor="name">Your name <span aria-hidden="true">*</span></label><input id="name" name="name" autoComplete="name" maxLength={120} required /></div>
      <div className="field">
        <label htmlFor="method">How would you prefer us to reach you?</label>
        <select id="method" name="preferredContact" value={method} onChange={event => setMethod(event.target.value as ContactMethod)}>
          <option value="email">By email</option>
          <option value="phone">By phone (call or text)</option>
        </select>
        <p className="field-hint">Choose one. You never need to provide both.</p>
      </div>
      {method === 'email' ? (
        <div className="field"><label htmlFor="email">Email address <span aria-hidden="true">*</span></label>
          <input id="email" key="email" type="email" name="email" inputMode="email" autoComplete="email" maxLength={254} required /></div>
      ) : (
        <div className="field"><label htmlFor="phone">Phone number <span aria-hidden="true">*</span></label>
          <input id="phone" key="phone" type="tel" name="phone" autoComplete="tel" inputMode="tel" maxLength={32} required /></div>
      )}
      <div className="field"><label htmlFor="message">How can we help? <span aria-hidden="true">*</span></label>
        <textarea id="message" name="message" rows={6} maxLength={5000} required placeholder="Tell us about the piece, your preferred wood, dimensions, or any questions you have." /></div>
      <div className="field"><label htmlFor="attachment">Attach a photo or document <span className="optional">(optional, up to 10 MB)</span></label>
        <input id="attachment" name="attachment" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" />
        <p className="field-hint">PDF, JPG, PNG, or WebP. Please do not upload sensitive personal information.</p>
      </div>
      <div className="form-actions">
        <button className={`submit-button ${state}`} type="submit" disabled={state === 'sending'}>
          {state === 'sending' ? <><RefreshCw className="sending-icon" size={22} aria-hidden="true" /> Sending…</>
            : state === 'sent' ? <><svg className="checkmark" viewBox="0 0 32 32" aria-hidden="true"><path d="M5 16l7 7L27 8" /></svg> Sent</>
            : <>Send message <ArrowRight size={19} aria-hidden="true" /></>}
        </button>
      </div>
      <p className="form-status" role="status" aria-live="polite">{state === 'sending' ? 'Sending your request…' : state === 'sent' ? 'Your request was received successfully. We will be in touch.' : ''}</p>
    </form>
    {error && <div className="error-toast" role="alert" tabIndex={-1} ref={errorRef} aria-label="Contact submission error">
      <div className="error-toast-content"><strong>{error.title}</strong><p>{error.message}</p><a href="/contact/">Contact Us</a></div>
      <div className="error-toast-actions"><button type="button" className="error-x" aria-label="Dismiss error" onClick={() => setError(null)}><X size={20} aria-hidden="true" /></button><button type="button" className="error-ok" onClick={() => setError(null)}>OK</button></div>
    </div>}
  </>;
}
