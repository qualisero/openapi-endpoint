'use client'

import { api } from '../lib/api'

export default function Pet() {
  const query = api.getPet.useQuery({ petId: '1' })
  return <p>{query.isPending ? 'loading' : query.data?.name}</p>
}
