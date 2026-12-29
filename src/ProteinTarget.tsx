import { setting } from './wheel'

// Outlines from the shared-baseline design, in order from 0 to 9.
const numerals = [
  'M37 0C61 0 73 15 73 43V57C73 85 61 100 37 100S1 85 1 57V43C1 15 13 0 37 0ZM37 18C26 18 22 26 22 43V57C22 74 26 82 37 82S52 74 52 57V43C52 26 48 18 37 18Z',
  'M29 16L52 1H70V99H49V25L29 37Z',
  'M2 32C2 12 16 0 37 0C58 0 71 11 71 29C71 42 65 51 49 64L28 82L42 80H72V99H2V82L38 51C47 43 50 38 50 31C50 23 45 18 36 18C27 18 22 23 22 32Z',
  'M3 29C4 10 18 0 38 0C58 0 70 11 70 27C70 38 65 45 56 48C66 51 73 59 73 71C73 89 59 100 37 100C15 100 2 89 1 69H22C23 78 28 82 37 82C46 82 52 78 52 70C52 62 46 58 36 58H26V41H36C45 41 50 37 50 30C50 22 45 18 37 18C29 18 24 22 23 29Z',
  'M0 61L39 1H65V60H75V78H65V99H45V78H0ZM21 60H45V23Z',
  'M9 1H68V19H25L23 38C27 35 33 33 41 33C60 33 73 46 73 65C73 87 59 100 37 100C16 100 3 89 1 70H22C24 78 29 82 37 82C47 82 52 76 52 66S46 50 37 50C30 50 25 53 22 57L3 55Z',
  'M71 27H51C49 21 45 17 38 17C27 17 21 26 21 44C26 38 33 35 43 35C61 35 73 47 73 66C73 87 59 100 38 100C14 100 1 84 1 55V47C1 17 14 0 38 0C57 0 69 11 71 27ZM37 52C27 52 22 58 22 67C22 76 28 82 37 82C47 82 52 76 52 67C52 58 47 52 37 52Z',
  'M2 1H72V17L35 99H12L49 20H2Z',
  'M37 0C58 0 70 10 70 27C70 36 65 43 57 47C67 51 73 59 73 71C73 89 60 100 37 100S1 89 1 71C1 59 7 51 17 47C9 43 4 36 4 27C4 10 16 0 37 0ZM37 17C29 17 24 21 24 29S29 41 37 41S50 37 50 29S45 17 37 17ZM37 57C27 57 22 61 22 70S27 83 37 83S52 79 52 70S47 57 37 57Z',
  'M3 73H23C25 79 29 83 36 83C47 83 53 74 53 56C48 62 41 65 31 65C13 65 1 53 1 34C1 13 15 0 36 0C60 0 73 16 73 45V53C73 83 60 100 36 100C17 100 5 89 3 73ZM37 48C47 48 52 42 52 33C52 24 46 18 37 18C27 18 22 24 22 33C22 42 27 48 37 48Z',
]

/** The heading. While the wheel turns, the numerals count along with it. */
export default function ProteinTarget({ grams, shown }: { grams: number; shown: number }) {
  // Typeset from the unit back, with a narrower advance for 1.
  const amount = String(shown)
  const digits = []
  let right = 0
  for (const digit of amount.split('').reverse()) {
    const x = right - (digit === '1' ? 70 : 74)
    digits.push(<path key={right} transform={`translate(${x})`} d={numerals[Number(digit)]} />)
    right -= digit === '1' ? 48 : 80
  }
  // Center each width as a whole. The unit then holds still from 20 to 99 g.
  const unit = [18, 42, 58, 81][setting(shown)]

  return (
    <h1 className="target" aria-label={grams + ' g protein'}>
      <svg
        className="amount"
        viewBox="-128 0 256 114"
        fill="currentColor"
        fillRule="evenodd"
        aria-hidden="true"
      >
        {/* The digits and the unit stand on y = 99. */}
        <g className="typeset" style={{ transform: `translate(${unit}px)` }}>
          <g className="digits">{digits}</g>
          <path
            className="unit"
            transform="translate(12 70.5) scale(0.5)"
            d="M46.5 1H62V53C62 72.5 51.2 82 30 82C19.2 82 10 79.6 3.4 75L9 62.4C15 66.3 22 68 29.7 68C41 68 45.4 63.4 45.4 54V49C41 54 35 56 26 56C9.1 56 0 46.3 0 28C0 10.1 9.5 0 26 0C35 0 41 2.4 45.5 8ZM16.8 28C16.8 37.4 21.3 42.2 31.1 42.2C40.7 42.2 45.4 37.5 45.4 28C45.4 18.6 40.7 13.8 31.1 13.8C21.3 13.8 16.8 18.6 16.8 28Z"
          />
        </g>
      </svg>
      <svg
        className="logotype"
        viewBox="0 0 437 100"
        fill="currentColor"
        fillRule="evenodd"
        aria-hidden="true"
      >
        <path d="M0 24H16L17 31Q23 23 36 23C53 23 62 34 62 53C62 72 52 83 36 83Q24 83 18 76V94L0 100ZM18 53C18 62.9 22.3 68 31 68C39.7 68 44 62.9 44 53C44 43.1 39.7 38 31 38C22.3 38 18 43.1 18 53Z" />
        <path transform="translate(69)" d="M0 24H16L17 33C20 26 26 23 35 23H38L32 40H30Q18 40 18 54V82H0Z" />
        <path
          transform="translate(107)"
          d="M0 53C0 33.3 10.1 23 31.5 23C52.9 23 63 33.3 63 53S52.9 83 31.5 83C10.1 83 0 72.7 0 53ZM18 53C18 63.4 22.2 68 31.5 68C40.8 68 45 63.4 45 53S40.8 38 31.5 38C22.2 38 18 42.6 18 53Z"
        />
        <path
          transform="translate(172)"
          d="M7 10L25 4V24H43V38H25V59C25 65 27 67 34 67H42V82H31C14 82 7 76 7 60V38H0V24H7Z"
        />
        <path
          transform="translate(219)"
          d="M0 53Q0 23 31 23C51.1 23 61 33.6 61 52V58H18C19 66 23 69.5 31.5 69.5C38 69.5 41 68 43 63.5H60.5C57.6 76.8 48.6 83 31 83Q0 83 0 53ZM18 47H43C42.5 39.6 38 36 31 36C23.4 36 19 39.8 18 47Z"
        />
        <path d="M287 24H305V82H287Z" />
        <path fill="var(--lime)" d="M283 0H309L296 19Z" />
        <path
          transform="translate(314)"
          d="M0 24H16L17 31C21 26 27 23 37 23C52 23 59 32 59 48V82H41V50Q41 38 30 38Q18 38 18 51V82H0Z"
        />
        <path
          opacity="0.55"
          transform="translate(380)"
          d="M5 24H57V37L20 73L34 68H59L54 82H-1V69L36 33L22 38H0Z"
        />
      </svg>
    </h1>
  )
}
