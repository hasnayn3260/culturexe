import type { ComponentProps } from 'react'
import { Input } from './input'

type Props = ComponentProps<typeof Input> & { id: string; options: string[] }

export function SuggestedInput({ id, options, ...props }: Props) {
  const listId = `${id}-choices`
  return (
    <>
      <Input {...props} id={id} list={options.length ? listId : undefined} />
      {options.length > 0 && (
        <datalist id={listId}>
          {options.map((option) => <option key={option} value={option} />)}
        </datalist>
      )}
    </>
  )
}
