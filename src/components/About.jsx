import { ABOUT } from '../content.js'

export default function About() {
  return (
    <section className="about" aria-labelledby="about-title">
      <h2 id="about-title">{ABOUT.title}</h2>
      <p className="about-lead">{ABOUT.lead}</p>
      {ABOUT.body.map((paragraph) => (
        <p key={paragraph}>{paragraph}</p>
      ))}
    </section>
  )
}
