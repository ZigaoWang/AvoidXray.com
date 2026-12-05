import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { recordAdminAction } from '@/lib/admin/adminLog'
import { revalidateTag } from 'next/cache'
import { CATALOG_TAG } from '@/lib/publicCache'
import { isForeignKeyViolation } from '@/lib/prismaErrors'

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const filmStock = await prisma.filmStock.findUnique({
      where: { id }
    })

    if (!filmStock) {
      return NextResponse.json({ error: 'Film not found' }, { status: 404 })
    }

    // See the camera route: the picture's moderation state gates the picture
    // and nothing else.
    const response = {
      ...filmStock,
      imageUrl: filmStock.imageStatus === 'approved' ? filmStock.imageUrl : null,
      imageStatus: undefined,
      imageUploadedBy: undefined,
      imageUploadedAt: undefined
    }

    return NextResponse.json(response)
  } catch (error) {
    console.error('Get film stock error:', error)
    return NextResponse.json(
      { error: 'Could not load that film' },
      { status: 500 }
    )
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user) {
      return NextResponse.json({ error: 'Sign in to do that' }, { status: 401 })
    }

    const userId = (session.user as { id: string }).id

    // Check if user is admin
    const user = await prisma.user.findUnique({
      where: { id: userId }
    })

    if (!user?.isAdmin) {
      return NextResponse.json(
        { error: 'Only admins can delete films' },
        { status: 403 }
      )
    }

    const { id: filmStockId } = await params

    const filmStock = await prisma.filmStock.findUnique({
      where: { id: filmStockId }
    })

    if (!filmStock) {
      return NextResponse.json({ error: 'Film not found' }, { status: 404 })
    }

    try {
      await prisma.filmStock.delete({
        where: { id: filmStockId }
      })
    } catch (error) {
      // A respool points at the stock it came from, and that relation is
      // Restrict, so the database refuses to delete a stock other stocks name
      // as their parent. Unhandled it came out as a 500, which reads as the
      // site being broken rather than a deletion that was refused.
      if (!isForeignKeyViolation(error)) throw error
      return NextResponse.json(
        { error: 'Another film lists this one as its parent. Update it before deleting.' },
        { status: 409 }
      )
    }
    await recordAdminAction(user, { action: 'delete', resource: 'films', targetIds: [filmStockId] })
    revalidateTag(CATALOG_TAG, 'max')

    return NextResponse.json({ message: 'Film deleted' })
  } catch (error) {
    console.error('Delete film stock error:', error)
    return NextResponse.json(
      { error: 'Could not delete that film' },
      { status: 500 }
    )
  }
}
