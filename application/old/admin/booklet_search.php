<?php
include('../connection.php');
 include("admin_header.php");
 ?>

<script language="JavaScript" src="calendar_eu.js"></script>
<link rel="stylesheet" href="calendar.css" />
<script language="javascript" src="showcalendar.js"></script>

<link href="stylesheet.css" rel="stylesheet" type="text/css" />
<link href="stylesheet1.css" rel="stylesheet" type="text/css" />


<body>
<table width="900" border="0" align="center" cellpadding="0" cellspacing="0">
  <tr>
    <td align="center" valign="top"></td>
  </tr>
  <tr>
    <td align="left" valign="top" height="10"></td>
  </tr>
  <tr>
    <td align="left" valign="top"><table width="100%" border="0" cellspacing="0" cellpadding="0">
      <tr>
        <td width="27" align="left" valign="top" class="tbtoplft"></td>
        <td width="846" align="center" valign="middle" class="tbtopbg"><span class="tttxt">Booklet Reports</span></td>
        <td width="27" align="left" valign="top" class="tbtoprit"></td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg"></td>
        <td align="center" valign="middle" bgcolor="#F2FAFD">
        <br/><form id="form1" name="form1" method="post" action="booklet_print.php">
          <table width="300" border="0" cellspacing="0" cellpadding="0">

            <tr>
              <td width="123" height="30" align="left" valign="middle" class="formtxt">Company Name</td>
              <td width="177" height="30" align="left" valign="middle"><label>
                <select name="recomp" id="recomp">
                 <option value="0" selected="selected">-[select]-</option>
                             <?php
												$qry="select * from t_cust_details";
												$sql=mysql_query($qry);
												while($rows=mysql_fetch_array($sql))
												{
												$name=$rows['f_comp_name'];
												$id=$rows['f_cust_id'];
												echo "<option value='$id'>$name</option>";
												}
                                            ?>
                </select>
              </label></td>
            </tr>
            <tr>
              <td height="30" align="left" valign="middle" class="formtxt">Vendor Name</td>
              <td height="30" align="left" valign="middle"><label>
                <select name="reven" id="reven">
                <option value="" selected="selected">-[select]-</option>
                             <?php
												$qry="select * from t_vendor_details";
												$sql=mysql_query($qry);
												while($rows=mysql_fetch_array($sql))
												{
												$name=$rows['f_vendor'];
												$id=$rows['f_vendor_id'];
												echo "<option value='$id'>$name</option>";
												}
                                            ?>
                </select>
              </label></td>
            </tr>
            <tr>
              <td height="30" colspan="2" align="center" valign="middle" class="formtxt"><label>
                <input type="submit" name="search_submit" id="search_submit" value="Search"  />
              </label></td>
              </tr>
          </table>
          <br />
          <br />
        </form>          </td>
        <td align="left" valign="top" class="tbritbg"></td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tbdowlft"></td>
        <td align="center" valign="middle" class="tbdowbg"></td>
        <td align="left" valign="top" class="tbdowrit"></td>
      </tr>
    </table></td>
  </tr>
  <tr>
    <td align="center" valign="top" height="10"></td>
  </tr>
  <tr>
    <td align="center" valign="top"><?php include("admin_footer.php");?></td>
  </tr>
</table>
</body>
</html>
