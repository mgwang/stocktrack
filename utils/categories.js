const CATEGORIES = [
  { id: 'food', name: '食品', color: '#FF5722' },
  { id: 'cosmetic', name: '化妆品', color: '#E91E63' },
  { id: 'medicine', name: '药品', color: '#2196F3' },
  { id: 'daily', name: '日用品', color: '#00BCD4' },
  { id: 'storedcard', name: '储值卡', color: '#FF9800' },
  { id: 'other', name: '其他', color: '#9E9E9E' }
]

const getCategoryById = (id) => {
  return CATEGORIES.find(c => c.id === id) || CATEGORIES.find(c => c.id === 'other')
}

module.exports = { CATEGORIES, getCategoryById }
