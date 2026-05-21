const DB_KEYS = {
  PRODUCTS: 'taxta_crm_products',
  SALES: 'taxta_crm_sales',
  SETTINGS: 'taxta_crm_settings',
  USERS: 'taxta_crm_users'
};

// Yordamchi funksiyalar
const getStorage = (key, defaultValue = []) => {
  const data = localStorage.getItem(key);
  return data ? JSON.parse(data) : defaultValue;
};

const setStorage = (key, data) => {
  localStorage.setItem(key, JSON.stringify(data));
};

// Initial data agar bo'sh bo'lsa
if (!localStorage.getItem(DB_KEYS.SETTINGS)) {
  setStorage(DB_KEYS.SETTINGS, { usd_rate: 12850 });
}

if (!localStorage.getItem(DB_KEYS.PRODUCTS)) {
  setStorage(DB_KEYS.PRODUCTS, []);
}

if (!localStorage.getItem(DB_KEYS.SALES)) {
  setStorage(DB_KEYS.SALES, []);
}

const api = {
  get: async (url) => {
    console.log(`[LocalStorage API] GET ${url}`);
    if (url === '/products') {
      return { data: getStorage(DB_KEYS.PRODUCTS) };
    }
    if (url === '/sales') {
      const sales = getStorage(DB_KEYS.SALES);
      // Backendda debt_sum hisoblab yuborilar edi
      return { 
        data: sales.map(s => ({
          ...s,
          debt_sum: Math.max(0, s.total_sum - s.paid_sum)
        })) 
      };
    }
    if (url === '/stats') {
      const products = getStorage(DB_KEYS.PRODUCTS);
      const sales = getStorage(DB_KEYS.SALES);
      
      const totalProducts = products.length;
      const totalSales = sales.length;
      const totalVolume = products.reduce((s, p) => s + (p.volume || 0), 0);
      const totalDebt = sales.reduce((s, sale) => s + Math.max(0, sale.total_sum - sale.paid_sum), 0);

      // Kunlik sotuvlar (oxirgi 7 kun)
      const dailyMap = {};
      sales.forEach(sale => {
        const date = new Date(sale.sold_at).toISOString().split('T')[0];
        if (!dailyMap[date]) dailyMap[date] = { date, count: 0, total: 0 };
        dailyMap[date].count += 1;
        dailyMap[date].total += sale.total_sum;
      });

      const dailySales = Object.values(dailyMap)
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 7);

      return {
        data: {
          totalProducts,
          totalSales,
          totalVolume,
          totalDebt,
          dailySales
        }
      };
    }
    if (url === '/settings') {
      return { data: getStorage(DB_KEYS.SETTINGS) };
    }
    if (url === '/auth/profile') {
      const user = getStorage('user', null);
      if (!user) throw { response: { status: 401 } };
      return { data: user };
    }
    return { data: null };
  },

  post: async (url, data) => {
    console.log(`[LocalStorage API] POST ${url}`, data);
    
    if (url === '/auth/login') {
      // Har qanday login ruxsat beradi (demo uchun)
      const mockUser = { id: 1, name: 'Admin', email: data.email || 'admin@admin.com', role: 'admin' };
      return { data: { token: 'mock-jwt-token', user: mockUser } };
    }

    if (url === '/products') {
      const products = getStorage(DB_KEYS.PRODUCTS);
      const newProduct = { 
        ...data, 
        id: Date.now(), 
        created_at: new Date().toISOString() 
      };
      products.push(newProduct);
      setStorage(DB_KEYS.PRODUCTS, products);
      return { data: newProduct };
    }

    if (url === '/sales') {
      const sales = getStorage(DB_KEYS.SALES);
      const products = getStorage(DB_KEYS.PRODUCTS);

      const newSale = {
        ...data,
        id: Date.now(),
        sold_at: new Date().toISOString(),
        total_sum: data.items.reduce((sum, item) => sum + item.total_sum, 0),
        debt_sum: Math.max(0, data.items.reduce((sum, item) => sum + item.total_sum, 0) - (data.paid_sum || 0))
      };

      // Ombor (stock) dan ayirish
      const updatedProducts = products.map(p => {
        const itemInSale = data.items.find(i => i.product_id === p.id);
        if (itemInSale) {
          const qty = p.quantity - itemInSale.qty;
          const volume = p.volume - (itemInSale.volume || 0);
          return {
            ...p,
            quantity: Math.max(0, qty),
            volume: Math.max(0, volume)
          };
        }
        return p;
      });

      setStorage(DB_KEYS.PRODUCTS, updatedProducts);
      sales.push(newSale);
      setStorage(DB_KEYS.SALES, sales);
      return { data: newSale };
    }

    if (url.startsWith('/sales/') && url.endsWith('/return')) {
      const saleId = parseInt(url.split('/')[2]);
      const sales = getStorage(DB_KEYS.SALES);
      const products = getStorage(DB_KEYS.PRODUCTS);
      
      const saleIndex = sales.findIndex(s => s.id === saleId);
      if (saleIndex !== -1) {
        const itemIndex = sales[saleIndex].items.findIndex(i => i.id === data.item_id);
        // localStorage mock'da item.id yo'q bo'lishi mumkin, product_id ishlatishimiz mumkin
        const itemInSale = sales[saleIndex].items.find(i => i.product_id === data.product_id || i.id === data.item_id);
        
        if (itemInSale) {
          // Omborga qaytarish
          const updatedProducts = products.map(p => {
            if (p.id === itemInSale.product_id) {
              return {
                ...p,
                quantity: p.quantity + data.return_qty,
                volume: p.volume + (data.return_volume || 0)
              };
            }
            return p;
          });
          setStorage(DB_KEYS.PRODUCTS, updatedProducts);
          
          // Savdoni o'zgartirish (miqdorni kamaytirish va pulni qaytarish)
          // Real backend'da item_id bo'yicha o'chirilishi yoki kamaytirilishi mumkin
          // Bu erda soddalik uchun faqat omborga qo'shdik
        }
      }
      return { data: { success: true } };
    }

    return { data: null };
  },

  put: async (url, data) => {
    console.log(`[LocalStorage API] PUT ${url}`, data);
    
    if (url === '/settings/usd-rate') {
      const settings = getStorage(DB_KEYS.SETTINGS);
      settings.usd_rate = data.rate;
      setStorage(DB_KEYS.SETTINGS, settings);
      return { data: settings };
    }

    if (url.startsWith('/products/')) {
      const id = parseInt(url.split('/').pop());
      const products = getStorage(DB_KEYS.PRODUCTS);
      const index = products.findIndex(p => p.id === id);
      if (index !== -1) {
        products[index] = { ...products[index], ...data };
        setStorage(DB_KEYS.PRODUCTS, products);
        return { data: products[index] };
      }
    }

    if (url.startsWith('/sales/')) {
      const id = parseInt(url.split('/').pop());
      const sales = getStorage(DB_KEYS.SALES);
      const index = sales.findIndex(s => s.id === id);
      if (index !== -1) {
        sales[index] = { 
            ...sales[index], 
            ...data,
            debt_sum: Math.max(0, sales[index].total_sum - (data.paid_sum !== undefined ? data.paid_sum : sales[index].paid_sum))
        };
        setStorage(DB_KEYS.SALES, sales);
        return { data: sales[index] };
      }
    }

    if (url === '/settings') {
      setStorage(DB_KEYS.SETTINGS, data);
      return { data };
    }

    return { data: null };
  },

  delete: async (url) => {
    console.log(`[LocalStorage API] DELETE ${url}`);
    if (url.startsWith('/products/')) {
      const id = parseInt(url.split('/').pop());
      const products = getStorage(DB_KEYS.PRODUCTS);
      const filtered = products.filter(p => p.id !== id);
      setStorage(DB_KEYS.PRODUCTS, filtered);
      return { data: { success: true } };
    }
    if (url.startsWith('/sales/')) {
      const id = parseInt(url.split('/').pop());
      const sales = getStorage(DB_KEYS.SALES);
      const filtered = sales.filter(s => s.id !== id);
      setStorage(DB_KEYS.SALES, filtered);
      return { data: { success: true } };
    }
    return { data: { success: true } };
  }

};

export default api;
