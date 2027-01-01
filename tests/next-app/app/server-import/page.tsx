import { api } from '../../lib/api'

export default function Page() {
  return <p>{Object.keys(api).join(', ')}</p>
}
