import { Router } from 'express'
import pool from '../db.js'

const router = Router()

const MAX_SEARCH_LENGTH = 100
const MAX_LIMIT = 100
const DEFAULT_PAGE_SIZE = 12

function escapeLikePattern(text) {
  return text.replace(/[\\%_]/g, (char) => `\\${char}`)
}

const SORT_OPTIONS = {
  newest: 'p.created_at desc, p.yauctions_item_id desc',
  oldest: 'p.created_at asc, p.yauctions_item_id asc',
  price_asc: 'p.price_jpy asc, p.title, p.id',
  price_desc: 'p.price_jpy desc, p.title, p.id'
}

function toProduct(row) {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    priceJpy: row.price_jpy,
    stock: row.stock,
    condition: row.condition,
    categoryName: row.category_name,
    categorySlug: row.category_slug,
    imageUrl: row.image_url
  }
}

router.get('/products', async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : ''
  if (q.length > MAX_SEARCH_LENGTH) {
    return res.status(400).json({ error: `La búsqueda admite como máximo ${MAX_SEARCH_LENGTH} caracteres` })
  }

  const category = typeof req.query.category === 'string' ? req.query.category.trim() : ''
  const orderBy = Object.hasOwn(SORT_OPTIONS, req.query.sort) ? SORT_OPTIONS[req.query.sort] : SORT_OPTIONS.newest

  const values = []
  let searchFilter = ''
  if (q !== '') {
    values.push(`%${escapeLikePattern(q)}%`)
    searchFilter += ` and (p.title ilike $${values.length} or c.name ilike $${values.length})`
  }
  if (category !== '') {
    values.push(category)
    searchFilter += ` and c.slug = $${values.length}`
  }

  const filterValues = [...values]

  if (req.query.limit !== undefined && req.query.page !== undefined) {
    return res.status(400).json({ error: 'Usa limit o page, no ambos' })
  }

  let limitClause = ''
  if (req.query.limit !== undefined) {
    const limit = Number(req.query.limit)
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
      return res.status(400).json({ error: `limit debe ser un entero entre 1 y ${MAX_LIMIT}` })
    }
    values.push(limit)
    limitClause = `limit $${values.length}`
  }

  // Paginación opcional
  let page = null
  let pageSize = DEFAULT_PAGE_SIZE
  if (req.query.page !== undefined) {
    page = Number(req.query.page)
    if (!Number.isInteger(page) || page < 1) {
      return res.status(400).json({ error: 'page debe ser un entero mayor o igual a 1' })
    }
    if (req.query.pageSize !== undefined) {
      pageSize = Number(req.query.pageSize)
      if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > MAX_LIMIT) {
        return res.status(400).json({ error: `pageSize debe ser un entero entre 1 y ${MAX_LIMIT}` })
      }
    }
    values.push(pageSize, (page - 1) * pageSize)
    limitClause = `limit $${values.length - 1} offset $${values.length}`
  }

  const productsQuery = pool.query(
    `select p.id, p.title, p.description, p.price_jpy, p.stock, p.condition,
            c.name as category_name, c.slug as category_slug, i.url as image_url
     from catalog.products p
     join catalog.categories c on c.id = p.category_id
     left join catalog.product_images i on i.product_id = p.id and i.position = 0
     where p.is_active ${searchFilter}
     order by ${orderBy}
     ${limitClause}`,
    values
  )

  if (page === null) {
    const { rows } = await productsQuery
    return res.json(rows.map(toProduct))
  }

  const [{ rows }, countResult] = await Promise.all([
    productsQuery,
    pool.query(
      `select count(*)::int as total
       from catalog.products p
       join catalog.categories c on c.id = p.category_id
       where p.is_active ${searchFilter}`,
      filterValues
    )
  ])

  const total = countResult.rows[0].total
  res.json({
    items: rows.map(toProduct),
    page,
    pageSize,
    total,
    totalPages: Math.ceil(total / pageSize)
  })
})

export default router