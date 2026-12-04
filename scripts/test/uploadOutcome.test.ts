/**
 * What the upload page says and where it lands: skipped files, the page a
 * publish goes to, and the confirmation shown there.
 *
 *   npx tsx scripts/test/uploadOutcome.test.ts
 */
import {
  detailsTitle, publishDestination, publishedMessage, publishPlace, skippedFilesMessage, splitImageFiles,
  type PublishPlace,
} from '../../src/app/upload/outcome'

let pass = 0
let fail = 0

function check(name: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got)
  const b = JSON.stringify(want)
  if (a === b) {
    pass++
  } else {
    fail++
    console.error(`  FAIL ${name}: got ${a}, want ${b}`)
  }
}

const f = (name: string, type: string) => ({ name, type })

// Which files go up
const mixed = splitImageFiles([f('a.jpg', 'image/jpeg'), f('notes.txt', 'text/plain'), f('b.HEIC', ''), f('scan.pdf', 'application/pdf')])
check('images kept in order', mixed.images.map(x => x.name), ['a.jpg', 'b.HEIC'])
check('the rest named', mixed.skipped.map(x => x.name), ['notes.txt', 'scan.pdf'])
check('heif by name', splitImageFiles([f('c.heif', '')]).images.length, 1)
check('no type and no known ending', splitImageFiles([f('README', '')]).skipped.length, 1)

check('nothing skipped', skippedFilesMessage([]), null)
check('one skipped', skippedFilesMessage(['notes.txt']), 'notes.txt was skipped. Only photos can be uploaded.')
check('two skipped', skippedFilesMessage(['a.txt', 'b.pdf']), '2 files were skipped: a.txt, b.pdf. Only photos can be uploaded.')
check(
  'many skipped',
  skippedFilesMessage(['a.txt', 'b.pdf', 'c.mov', 'd.zip', 'e.doc']),
  '5 files were skipped: a.txt, b.pdf, c.mov and 2 more. Only photos can be uploaded.',
)

// Where a publish lands: the album that was chosen, else the roll, else the profile
const lisbon = { id: 'a1', name: 'Lisbon' }
const albumAndRoll = publishPlace({ rollId: 'r1', album: lisbon, username: 'ana' })
const albumOnly = publishPlace({ rollId: null, album: lisbon, username: 'ana' })
const roll = publishPlace({ rollId: 'r1', album: null, username: 'ana' })
const profile = publishPlace({ username: 'ana' })
const nowhere = publishPlace({})
check('a chosen album comes first', albumAndRoll, { kind: 'album', id: 'a1', name: 'Lisbon', rollMade: true })
check('album without a roll', albumOnly, { kind: 'album', id: 'a1', name: 'Lisbon', rollMade: false })
check('then the roll', roll, { kind: 'roll', id: 'r1' })
check('then the profile', profile, { kind: 'profile', username: 'ana' })
check('nobody known', nowhere, { kind: 'nowhere' })

check('lands on the album, roll or not', publishDestination(albumAndRoll), '/albums/a1')
check('lands on the album', publishDestination(albumOnly), '/albums/a1')
check('lands on the roll', publishDestination(roll), '/rolls/r1')
check('lands on the profile, newest first', publishDestination(profile), '/ana?sort=recent')
check('lands home', publishDestination(nowhere), '/')

// What it says there: always where the photos went
const said = (place: PublishPlace, total: number, waiting = 0, privateCount = 0, own = true) =>
  publishedMessage({ place, total, waiting, privateCount, own })
check('album and roll', said(albumAndRoll, 2), '2 photos published to the album Lisbon and as a new roll')
check('album', said(albumOnly, 1), '1 photo published to the album Lisbon')
check('album with no name in hand', said(publishPlace({ album: { id: 'a1', name: '' } }), 1), '1 photo published to the album')
check('roll', said(roll, 3), '3 photos published as a new roll')
check('profile', said(profile, 1), '1 photo published to your profile')
check('another account\'s profile', said(profile, 1, 0, 0, false), '1 photo published to @ana')
check('nowhere known', said(nowhere, 3), '3 photos published')
check('all private', said(roll, 3, 0, 3), '3 private photos published as a new roll. Only you can see them, in Your photos.')
check('one private', said(profile, 1, 0, 1), '1 private photo published to your profile. Only you can see it, in Your photos.')
check('some private', said(albumOnly, 5, 0, 2), '5 photos published to the album Lisbon, 2 of them private. The private ones are in Your photos.')
check('one of them private', said(roll, 5, 0, 1), '5 photos published as a new roll, 1 of them private. The private one is in Your photos.')
check('private for another account', said(roll, 3, 0, 3, false), '3 private photos published as a new roll.')
check('some waiting', said(roll, 5, 2), '3 photos published as a new roll, 2 waiting for review')
check('all waiting', said(albumAndRoll, 2, 2), '2 photos sent to the album Lisbon and as a new roll, waiting for review. You will get a notification when an admin decides.')
check('waiting and private', said(roll, 5, 2, 3), '3 private photos published as a new roll, 2 waiting for review. Only you can see them, in Your photos.')

// One photo is not a roll
check('one photo', detailsTitle(1), 'Photo details')
check('several', detailsTitle(4), 'Roll details')

console.log(`  ${pass} passed, ${fail} failed`)
process.exit(fail === 0 ? 0 : 1)
