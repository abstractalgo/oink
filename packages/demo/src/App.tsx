import { oink } from 'oink';

const container = oink(`
  max-width: 800px;
  margin: 0 auto;
`);

const title = oink(`
  font-size: 2.5rem;
  color: #333;
  margin-bottom: 2rem;
`);

const card = oink(`
  background: white;
  border-radius: 8px;
  padding: 1.5rem;
  margin-bottom: 1rem;
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
  transition: transform 0.2s, box-shadow 0.2s;

  :hover {
    transform: translateY(-2px);
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
  }
`);

const cardTitle = oink(`
  font-size: 1.25rem;
  color: #1a1a1a;
  margin-bottom: 0.5rem;
`);

const cardText = oink(`
  color: #666;
  line-height: 1.6;
`);

const button = oink(`
  display: inline-block;
  padding: 0.75rem 1.5rem;
  background: #0066cc;
  color: white;
  border: none;
  border-radius: 4px;
  font-size: 1rem;
  cursor: pointer;
  transition: background 0.2s;

  :hover {
    background: #0052a3;
  }

  :active {
    background: #004080;
  }
`);

const badge = oink(`
  display: inline-block;
  padding: 0.25rem 0.75rem;
  background: #e8f4fd;
  color: #0066cc;
  border-radius: 999px;
  font-size: 0.875rem;
  font-weight: 500;
`);

export default function App() {
  return (
    <div className={container}>
      <h1 className={title}>Oink Demo</h1>

      <div className={card}>
        <h2 className={cardTitle}>Interactive Card</h2>
        <p className={cardText}>
          This card has hover effects! Move your mouse over it to see the
          transform and shadow changes. All styling is written inline using
          oink() and extracted at build time.
        </p>
      </div>

      <div className={card}>
        <h2 className={cardTitle}>Buttons with States</h2>
        <p className={cardText} style={{ marginBottom: '1rem' }}>
          Buttons with hover and active states:
        </p>
        <button className={button}>Click Me</button>
      </div>

      <div className={card}>
        <h2 className={cardTitle}>Badges</h2>
        <p className={cardText} style={{ marginBottom: '1rem' }}>
          Simple badge component:
        </p>
        <span className={badge}>New</span>{' '}
        <span className={badge}>Featured</span>{' '}
        <span className={badge}>Popular</span>
      </div>
    </div>
  );
}
