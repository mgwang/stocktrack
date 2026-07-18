const CATEGORIES = [
  { id: 'food', name: '食品', icon: '🍎', color: '#FF5722' },
  { id: 'cosmetic', name: '化妆品', icon: '💄', color: '#E91E63' },
  { id: 'medicine', name: '药品', icon: '💊', color: '#2196F3' },
  { id: 'daily', name: '日用品', icon: '🧴', color: '#00BCD4' },
  { id: 'other', name: '其他', icon: '📦', color: '#9E9E9E' },
  { id: 'storedcard', name: '储值卡', icon: '💳', color: '#FF9800' }
]

const getCategoryById = (id) => {
  return CATEGORIES.find(c => c.id === id) || CATEGORIES[4]
}

module.exports = { CATEGORIES, getCategoryById }
