import { Input } from '@/components/ui/input'
import SearchableSelect from '@/features/control-lists/components/SearchableSelect'

type Props = {
  id: string
  organisationId?: string | null
  value: string
  options: string[]
  onValueChange: (value: string) => void
  className: string
  canAdd?: boolean
  disabled?: boolean
  invalid?: boolean
  required?: boolean
}

export default function OrganisationBranchField({ id, organisationId, value, options, onValueChange, className, canAdd, disabled, invalid, required }: Props) {
  const guidanceId = `${id}-guidance`
  if (!organisationId) {
    return (
      <>
        <Input id={id} value={value} className={className} aria-describedby={guidanceId} readOnly disabled />
        <p id={guidanceId} className="mt-1 text-xs text-[#526A88]">Assign an organisation to select a branch.</p>
      </>
    )
  }

  return (
    <>
      <SearchableSelect
        key={organisationId}
        id={id}
        value={value}
        options={[
          ...(required ? [] : [{ value: '', label: 'No branch' }]),
          ...options.map((branch) => ({ value: branch })),
        ]}
        placeholder="Search branches"
        onValueChange={onValueChange}
        disabled={disabled}
        invalid={invalid}
        required={required}
        createLabel="branch"
        createDescription="Save the user to make this branch available for the selected organisation."
        onCreate={canAdd ? (branch) => {
          if (branch.length > 120) throw new Error('Use 120 characters or fewer.')
        } : undefined}
      />
      {!options.length && !canAdd && !disabled && (
        <p className="mt-1 text-xs text-[#526A88]">No branches are available yet. Contact your administrator to add one.</p>
      )}
    </>
  )
}
