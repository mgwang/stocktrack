const { CATEGORIES } = require('./categories')

const buildFilterOptions = (page, items) => {
  const users = new Set()
  const locations = new Set()
  const tags = new Set()
  
  items.forEach(item => {
    if (item.owner_name) users.add(item.owner_name)
    if (item.location) locations.add(item.location)
    if (item.tags) item.tags.forEach(t => tags.add(t))
  })

  const hasUncategorized = items.some(item => !item.category)
  const hasEmptyUser = items.some(item => !item.owner_name)
  const hasEmptyLocation = items.some(item => !item.location)
  const hasEmptyTag = items.some(item => !item.tags || item.tags.length === 0)

  return {
    users: [
      ...Array.from(users).map(u => ({ value: u, _selected: page.data.selectedUsers.indexOf(u) >= 0 })),
      ...(hasEmptyUser ? [{ value: '__empty', name: '（空值）', _selected: page.data.selectedUsers.indexOf('__empty') >= 0 }] : [])
    ],
    categories: [
      ...CATEGORIES.map(c => ({ id: c.id, name: c.name, _selected: page.data.selectedCategories.indexOf(c.id) >= 0 })),
      ...(hasUncategorized ? [{ id: '__uncategorized', name: '无分类', _selected: page.data.selectedCategories.indexOf('__uncategorized') >= 0 }] : []),
      { id: '__empty', name: '（空值）', _selected: page.data.selectedCategories.indexOf('__empty') >= 0 }
    ],
    locations: [
      ...Array.from(locations).map(l => ({ value: l, _selected: page.data.selectedLocations.indexOf(l) >= 0 })),
      ...(hasEmptyLocation ? [{ value: '__empty', name: '（空值）', _selected: page.data.selectedLocations.indexOf('__empty') >= 0 }] : [])
    ],
    tags: [
      ...Array.from(tags).map(t => ({ value: t, _selected: page.data.selectedTags.indexOf(t) >= 0 })),
      ...(hasEmptyTag ? [{ value: '__empty', name: '（空值）', _selected: page.data.selectedTags.indexOf('__empty') >= 0 }] : [])
    ]
  }
}

const isEmpty = (val) => val === null || val === undefined || val === '' || (Array.isArray(val) && val.length === 0)

const applyFilters = (page, items) => {
  if (page.data.selectedUsers.length > 0) {
    items = items.filter(item => {
      if (page.data.selectedUsers.indexOf('__empty') >= 0 && isEmpty(item.owner_name)) return true
      return page.data.selectedUsers.indexOf(item.owner_name) >= 0
    })
  }

  if (page.data.selectedCategories.length > 0) {
    items = items.filter(item => {
      if (page.data.selectedCategories.indexOf('__empty') >= 0 && isEmpty(item.category)) return true
      if (page.data.selectedCategories.indexOf('__uncategorized') >= 0 && !item.category) return true
      return page.data.selectedCategories.indexOf(item.category) >= 0
    })
  }

  if (page.data.selectedLocations.length > 0) {
    items = items.filter(item => {
      if (page.data.selectedLocations.indexOf('__empty') >= 0 && isEmpty(item.location)) return true
      return page.data.selectedLocations.indexOf(item.location) >= 0
    })
  }

  if (page.data.selectedTags.length > 0) {
    items = items.filter(item => {
      if (page.data.selectedTags.indexOf('__empty') >= 0 && isEmpty(item.tags)) return true
      return item.tags && item.tags.some(t => page.data.selectedTags.indexOf(t) >= 0)
    })
  }

  if (page.data.keyword) {
    items = items.filter(item => item.name && item.name.toLowerCase().indexOf(page.data.keyword.toLowerCase()) >= 0)
  }

  return items
}

const toggleFilterOption = (page, e, reloadFn) => {
  const { type, value } = e.currentTarget.dataset
  const map = {
    user: 'selectedUsers',
    category: 'selectedCategories',
    location: 'selectedLocations',
    tag: 'selectedTags'
  }
  const key = map[type]
  if (!key) return

  const list = [...page.data[key]]
  const idx = list.indexOf(value)
  if (idx >= 0) {
    list.splice(idx, 1)
  } else {
    list.push(value)
  }
  
  const optionsKey = type === 'category' ? 'categories' : type + 's'
  const options = page.data.filterOptions[optionsKey] || []
  const updatedOptions = options.map(opt => {
      const optValue = type === 'category' ? opt.id : opt.value
    return { ...opt, _selected: list.indexOf(optValue) >= 0 }
  })

  page.setData({
    [key]: list,
    [`filterOptions.${optionsKey}`]: updatedOptions
  }, () => {
    updateFilterCount(page)
    reloadFn.call(page)
  })
}

const updateFilterCount = (page) => {
  const count = page.data.selectedUsers.length +
    page.data.selectedCategories.length +
    page.data.selectedLocations.length +
    page.data.selectedTags.length
  page.setData({ activeFilterCount: count })
}

const clearFilter = (page, reloadFn) => {
  const resetSelected = (list) => list.map(item => ({ ...item, _selected: false }))
  page.setData({
    selectedUsers: [],
    selectedCategories: [],
    selectedLocations: [],
    selectedTags: [],
    activeFilterCount: 0,
    showFilter: false,
    'filterOptions.users': resetSelected(page.data.filterOptions.users),
    'filterOptions.categories': resetSelected(page.data.filterOptions.categories),
    'filterOptions.locations': resetSelected(page.data.filterOptions.locations),
    'filterOptions.tags': resetSelected(page.data.filterOptions.tags)
  }, () => {
    reloadFn.call(page)
  })
}

const toggleBatchMode = (page, reloadFn) => {
  const newMode = !page.data.batchMode
  page.setData({
    batchMode: newMode,
    selectedIds: newMode ? [] : page.data.selectedIds
  })
  if (!newMode) {
    reloadFn.call(page)
  }
}

const toggleSelect = (page, e, listKey) => {
  try { if (e && typeof e.stopPropagation === 'function') e.stopPropagation() } catch (err) {}
  const ds = (e && e.currentTarget && e.currentTarget.dataset) || (e && e.target && e.target.dataset) || {}
  const id = ds.id || ds._id
  if (!id) return

  const list = page.data[listKey].map(item => {
    if (item._id === id) {
      return { ...item, _selected: !item._selected }
    }
    return item
  })
  const selectedIds = list.filter(item => item._selected).map(item => item._id)
  page.setData({ [listKey]: list, selectedIds })
}

const selectAll = (page, listKey) => {
  const allSelected = page.data.selectedIds.length === page.data[listKey].length
  const list = page.data[listKey].map(item => ({
    ...item,
    _selected: !allSelected
  }))
  const selectedIds = allSelected ? [] : list.filter(item => item._selected).map(item => item._id)
  page.setData({ [listKey]: list, selectedIds })
}

module.exports = {
  buildFilterOptions,
  applyFilters,
  toggleFilterOption,
  updateFilterCount,
  clearFilter,
  toggleBatchMode,
  toggleSelect,
  selectAll
}
