import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import { slides } from '../data/portfolio';

const count = slides.length;
const minSwipe = 55;

export default function HeroCarousel() {
  const [index, setIndex] = useState(0);
  const [offset, setOffset] = useState(0);
  const tracking = useRef<{ startX: number; startY: number; pointerId: number } | null>(null);
  const [dragging, setDragging] = useState(false);

  function show(next: number) { setIndex((next + count) % count); setOffset(0); }
  function move(delta: number) { show(index + delta); }
  function down(event: PointerEvent<HTMLDivElement>) {
    if ((event.target as HTMLElement).closest('button, a')) return;
    tracking.current = { startX: event.clientX, startY: event.clientY, pointerId: event.pointerId };
    setDragging(false);
  }
  function drag(event: PointerEvent<HTMLDivElement>) {
    const touch = tracking.current;
    if (!touch || touch.pointerId !== event.pointerId) return;
    const dx = event.clientX - touch.startX;
    const dy = event.clientY - touch.startY;
    if (Math.abs(dx) < 8 || Math.abs(dy) > Math.abs(dx) * 1.35) return;
    if (!dragging) {
      (event.currentTarget as HTMLDivElement).setPointerCapture(event.pointerId);
      setDragging(true);
    }
    setOffset(dx);
  }
  function end(event: PointerEvent<HTMLDivElement>) {
    const touch = tracking.current;
    if (!touch || touch.pointerId !== event.pointerId) return;
    const dx = event.clientX - touch.startX;
    tracking.current = null;
    setDragging(false);
    if (Math.abs(dx) > minSwipe) move(dx < 0 ? 1 : -1);
    else setOffset(0);
  }
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'ArrowRight') { event.preventDefault(); move(1); }
    if (event.key === 'ArrowLeft') { event.preventDefault(); move(-1); }
    if (event.key === 'Home') { event.preventDefault(); show(0); }
    if (event.key === 'End') { event.preventDefault(); show(count - 1); }
  }

  return <section aria-label="Featured woodworking design studies" className="hero-carousel">
    <div className="carousel-viewport" role="region" aria-roledescription="carousel" aria-label="Featured work"
      tabIndex={0} onKeyDown={onKeyDown} onPointerDown={down} onPointerMove={drag}
      onPointerUp={end} onPointerCancel={end}>
      <div className={`carousel-track${dragging ? ' is-dragging' : ''}`}
        style={{ transform: `translate3d(calc(-${index * 100}% + ${offset}px),0,0)` }}>
        {slides.map((slide, i) => <article className="carousel-slide" key={slide.id} aria-roledescription="slide"
          aria-label={`${i + 1} of ${count}: ${slide.title.replace('\n', ' ')}`} aria-hidden={i !== index}>
          <img className="slide-image" src={slide.image} alt={slide.alt} draggable={false} loading={i === 0 ? 'eager' : 'lazy'} />
          <div className="slide-shade" aria-hidden="true" />
          <div className="container slide-content">
            <p className="hero-eyebrow"><span className="hairline" />{slide.eyebrow}</p>
            <h1>{slide.title.split('\n').map((line, lineIndex) => <span key={lineIndex}>{line}<br /></span>)}</h1>
            <p className="hero-description">{slide.caption}</p>
            <a className="hero-link" tabIndex={i === index ? 0 : -1} href={slide.href}>{slide.link} <ArrowRight size={19} aria-hidden="true" /></a>
          </div>
        </article>)}
      </div>
      <button type="button" className="carousel-arrow carousel-left" aria-label="Previous photo" onClick={() => move(-1)}>
        <ChevronLeft size={25} aria-hidden="true" />
      </button>
      <button type="button" className="carousel-arrow carousel-right" aria-label="Next photo" onClick={() => move(1)}>
        <ChevronRight size={25} aria-hidden="true" />
      </button>
      <div className="carousel-bottom container">
        <div className="carousel-indicators" role="group" aria-label="Choose a photo">
          {slides.map((slide, i) => <button className={`carousel-indicator${i === index ? ' active' : ''}`}
            type="button" key={slide.id} aria-label={`Go to photo ${i + 1}`} aria-pressed={i === index}
            onClick={() => show(i)} />)}
        </div>
        <span className="carousel-count">{String(index + 1).padStart(2, '0')} <span>/</span> {String(count).padStart(2, '0')}</span>
      </div>
    </div>
  </section>;
}
