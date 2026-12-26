package org.dclmosun2.app.data

import android.content.Context
import android.util.LruCache
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

class OfflineRepositories(context: Context) {

    private val appContext = context.applicationContext
    private val bibleBookCache = LruCache<String, Map<Int, List<BibleVerse>>>(3)

    @Volatile
    private var hymnsCache: List<HymnItem>? = null

    @Volatile
    private var doctrinesCache: List<DoctrineItem>? = null

    val allBibleBooks: List<BibleBookInfo> = listOf(
        BibleBookInfo("Genesis", 50, "OT", "Pentateuch"),
        BibleBookInfo("Exodus", 40, "OT", "Pentateuch"),
        BibleBookInfo("Leviticus", 27, "OT", "Pentateuch"),
        BibleBookInfo("Numbers", 36, "OT", "Pentateuch"),
        BibleBookInfo("Deuteronomy", 34, "OT", "Pentateuch"),
        BibleBookInfo("Joshua", 24, "OT", "History"),
        BibleBookInfo("Judges", 21, "OT", "History"),
        BibleBookInfo("Ruth", 4, "OT", "History"),
        BibleBookInfo("1 Samuel", 31, "OT", "History"),
        BibleBookInfo("2 Samuel", 24, "OT", "History"),
        BibleBookInfo("1 Kings", 22, "OT", "History"),
        BibleBookInfo("2 Kings", 25, "OT", "History"),
        BibleBookInfo("1 Chronicles", 29, "OT", "History"),
        BibleBookInfo("2 Chronicles", 36, "OT", "History"),
        BibleBookInfo("Ezra", 10, "OT", "History"),
        BibleBookInfo("Nehemiah", 13, "OT", "History"),
        BibleBookInfo("Esther", 10, "OT", "History"),
        BibleBookInfo("Job", 42, "OT", "Poetry & Wisdom"),
        BibleBookInfo("Psalms", 150, "OT", "Poetry & Wisdom"),
        BibleBookInfo("Proverbs", 31, "OT", "Poetry & Wisdom"),
        BibleBookInfo("Ecclesiastes", 12, "OT", "Poetry & Wisdom"),
        BibleBookInfo("Song of Solomon", 8, "OT", "Poetry & Wisdom"),
        BibleBookInfo("Isaiah", 66, "OT", "Major Prophets"),
        BibleBookInfo("Jeremiah", 52, "OT", "Major Prophets"),
        BibleBookInfo("Lamentations", 5, "OT", "Major Prophets"),
        BibleBookInfo("Ezekiel", 48, "OT", "Major Prophets"),
        BibleBookInfo("Daniel", 12, "OT", "Major Prophets"),
        BibleBookInfo("Hosea", 14, "OT", "Minor Prophets"),
        BibleBookInfo("Joel", 3, "OT", "Minor Prophets"),
        BibleBookInfo("Amos", 9, "OT", "Minor Prophets"),
        BibleBookInfo("Obadiah", 1, "OT", "Minor Prophets"),
        BibleBookInfo("Jonah", 4, "OT", "Minor Prophets"),
        BibleBookInfo("Micah", 7, "OT", "Minor Prophets"),
        BibleBookInfo("Nahum", 3, "OT", "Minor Prophets"),
        BibleBookInfo("Habakkuk", 3, "OT", "Minor Prophets"),
        BibleBookInfo("Zephaniah", 3, "OT", "Minor Prophets"),
        BibleBookInfo("Haggai", 2, "OT", "Minor Prophets"),
        BibleBookInfo("Zechariah", 14, "OT", "Minor Prophets"),
        BibleBookInfo("Malachi", 4, "OT", "Minor Prophets"),
        BibleBookInfo("Matthew", 28, "NT", "Gospels"),
        BibleBookInfo("Mark", 16, "NT", "Gospels"),
        BibleBookInfo("Luke", 24, "NT", "Gospels"),
        BibleBookInfo("John", 21, "NT", "Gospels"),
        BibleBookInfo("Acts", 28, "NT", "Acts / History"),
        BibleBookInfo("Romans", 16, "NT", "Epistles"),
        BibleBookInfo("1 Corinthians", 16, "NT", "Epistles"),
        BibleBookInfo("2 Corinthians", 13, "NT", "Epistles"),
        BibleBookInfo("Galatians", 6, "NT", "Epistles"),
        BibleBookInfo("Ephesians", 6, "NT", "Epistles"),
        BibleBookInfo("Philippians", 4, "NT", "Epistles"),
        BibleBookInfo("Colossians", 4, "NT", "Epistles"),
        BibleBookInfo("1 Thessalonians", 5, "NT", "Epistles"),
        BibleBookInfo("2 Thessalonians", 3, "NT", "Epistles"),
        BibleBookInfo("1 Timothy", 6, "NT", "Epistles"),
        BibleBookInfo("2 Timothy", 4, "NT", "Epistles"),
        BibleBookInfo("Titus", 3, "NT", "Epistles"),
        BibleBookInfo("Philemon", 1, "NT", "Epistles"),
        BibleBookInfo("Hebrews", 13, "NT", "Epistles"),
        BibleBookInfo("James", 5, "NT", "Epistles"),
        BibleBookInfo("1 Peter", 5, "NT", "Epistles"),
        BibleBookInfo("2 Peter", 3, "NT", "Epistles"),
        BibleBookInfo("1 John", 5, "NT", "Epistles"),
        BibleBookInfo("2 John", 1, "NT", "Epistles"),
        BibleBookInfo("3 John", 1, "NT", "Epistles"),
        BibleBookInfo("Jude", 1, "NT", "Epistles"),
        BibleBookInfo("Revelation", 22, "NT", "Prophecy")
    )

    private fun normalizeBookKey(name: String): String =
        name.replace("\\s+".toRegex(), "").lowercase()

    suspend fun getBookChapters(bookName: String): Map<Int, List<BibleVerse>> =
        withContext(Dispatchers.IO) {
            val key = normalizeBookKey(bookName)
            bibleBookCache.get(key)?.let { return@withContext it }

            val map = linkedMapOf<Int, List<BibleVerse>>()
            try {
                val jsonText = appContext.assets.open("bible/$key.json")
                    .bufferedReader().use { it.readText() }
                val chaptersArr = JSONArray(jsonText)
                for (i in 0 until chaptersArr.length()) {
                    val chObj = chaptersArr.getJSONObject(i)
                    val chNum = chObj.optString("chapter").toIntOrNull() ?: chObj.optInt("chapter", i + 1)
                    val versesArr = chObj.optJSONArray("verses") ?: continue
                    val list = ArrayList<BibleVerse>(versesArr.length())
                    for (j in 0 until versesArr.length()) {
                        val vObj = versesArr.getJSONObject(j)
                        val vNum = vObj.optString("verse").toIntOrNull() ?: vObj.optInt("verse", j + 1)
                        val vText = vObj.optString("text").trim()
                        list.add(BibleVerse(vNum, vText))
                    }
                    map[chNum] = list
                }
                if (map.isNotEmpty()) {
                    bibleBookCache.put(key, map)
                }
            } catch (_: Exception) {
            }
            map
        }

    suspend fun getHymns(): List<HymnItem> = withContext(Dispatchers.IO) {
        hymnsCache?.let { return@withContext it }
        val result = mutableListOf<HymnItem>()
        try {
            val jsonText = appContext.assets.open("ghs-hymns.json")
                .bufferedReader().use { it.readText() }
            val arr = JSONArray(jsonText)
            for (i in 0 until arr.length()) {
                val o = arr.getJSONObject(i)
                val versesArr = o.optJSONArray("verses")
                val verses = if (versesArr != null) {
                    List(versesArr.length()) { idx -> versesArr.optString(idx) }
                } else emptyList()
                result.add(
                    HymnItem(
                        number = o.optString("number"),
                        title = o.optString("title"),
                        chorus = o.optString("chorus"),
                        verses = verses,
                        soundUrl = o.optString("sound"),
                        category = o.optString("category", "general").trim()
                    )
                )
            }
            hymnsCache = result
        } catch (_: Exception) {
        }
        result
    }

    suspend fun getDoctrines(): List<DoctrineItem> = withContext(Dispatchers.IO) {
        doctrinesCache?.let { return@withContext it }
        val result = mutableListOf<DoctrineItem>()
        try {
            val jsonText = appContext.assets.open("doctrines.json")
                .bufferedReader().use { it.readText() }
            val arr = JSONArray(jsonText)
            for (i in 0 until arr.length()) {
                val o = arr.getJSONObject(i)
                fun readParaList(key: String): List<String> {
                    val pArr = o.optJSONArray(key) ?: return emptyList()
                    return List(pArr.length()) { idx -> pArr.optString(idx) }
                }
                val refsArr = o.optJSONArray("refs")
                val refs = if (refsArr != null) {
                    List(refsArr.length()) { idx ->
                        val r = refsArr.getJSONObject(idx)
                        DoctrineRef(
                            label = r.optString("label"),
                            book = r.optString("book"),
                            chapter = r.optInt("chapter", 1),
                            start = r.optInt("start", 1),
                            end = r.optInt("end", 1)
                        )
                    }
                } else emptyList()
                result.add(
                    DoctrineItem(
                        id = o.optInt("id", i + 1),
                        title = o.optString("title"),
                        summary = o.optString("summary"),
                        focalScripture = o.optString("focalScripture"),
                        focalText = o.optString("focalText"),
                        introduction = o.optString("introduction"),
                        point1Title = o.optString("point1Title"),
                        point1Paragraphs = readParaList("point1Paragraphs"),
                        point2Title = o.optString("point2Title"),
                        point2Paragraphs = readParaList("point2Paragraphs"),
                        point3Title = o.optString("point3Title"),
                        point3Paragraphs = readParaList("point3Paragraphs"),
                        applicationParagraphs = readParaList("applicationParagraphs"),
                        refs = refs
                    )
                )
            }
            doctrinesCache = result
        } catch (_: Exception) {
        }
        result
    }
}
