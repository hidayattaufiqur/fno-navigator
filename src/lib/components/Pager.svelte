<script>
  let { page = 1, pageSize = 20, total = 0, onPrev = () => {}, onNext = () => {} } = $props()

  const totalPages = $derived(Math.ceil(total / pageSize))
  const start = $derived((page - 1) * pageSize + 1)
  const end = $derived(Math.min(page * pageSize, total))
</script>

{#if totalPages > 1}
  <nav class="pager" aria-label="Pages">
    <span>{start} to {end} of {total}</span>
    <button type="button" class="btn" disabled={page <= 1} onclick={onPrev} aria-label="Previous page">Previous</button>
    <button type="button" class="btn" disabled={page >= totalPages} onclick={onNext} aria-label="Next page">Next</button>
  </nav>
{/if}

<style>
  .pager {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 14px;
    color: var(--clr-text-muted);
  }
  span {
    margin-right: auto;
  }
</style>
