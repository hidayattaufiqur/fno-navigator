<script>
  // A long table or field name breaks between its words, never inside one
  let { name } = $props()
  const parts = $derived(name.split(/(?<=[a-z.])(?=[A-Z])|(?<=\.)/))
</script>

{#each parts as part, i}{#if i}<wbr />{/if}{part}{/each}
