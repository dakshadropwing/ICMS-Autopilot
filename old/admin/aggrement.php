<?php
include('../connection.php');
 include("admin_header.php");
 ?>
<script type="text/javascript" src="agreerateby.js"> </script>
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
        <td width="846" align="center" valign="middle" class="tbtopbg"><span class="tttxt">Agreement Reports</span></td>
        <td width="27" align="left" valign="top" class="tbtoprit">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="center" valign="middle" bgcolor="#F2FAFD">
        <br/><form id="form1" name="form1" method="post" action="agree_print.php">
          <table width="300" border="0" cellspacing="0" cellpadding="0">

            <tr>
              <td height="30" align="left" valign="middle" class="formtxt">Company Name</td>
              <td height="30" align="left" valign="middle"><label>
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
                <option value="0" selected="selected">-[select]-</option>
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
              <td height="30" align="left" valign="middle" class="formtxt">Rate BY</td>
              <td height="30" align="left" valign="middle"><label>
                <select name="rerate" id="rerate" onChange="aggrate(this.value);">
                <option value="select" selected>-[select]-</option>
                                   <option value="Zone">Zone</option>
                                   <option value="Special">Special</option>
                </select>
              </label></td>
            </tr>
            <tr>
              <td width="123" height="30" align="left" valign="middle" class="formtxt">Zone</td>
              <td width="177" height="30" align="left" valign="middle"><label>
                <select name="zone" id="zone">
                  <option>-[select]-</option>
                </select>
              </label></td>
            </tr>
            <tr>
              <td height="30" align="left" valign="middle" class="formtxt">Country</td>
              <td height="30" align="left" valign="middle" class="formtxt"><label>
                <select name="county" id="county">
                  <option value="select">-[select]-</option>
                </select>
              </label></td>
            </tr>
            <tr>
              <td height="30" colspan="2" align="center" valign="middle" class="formtxt"><label>
                <input type="submit" name="search_submit" id="search_submit" value="View"  />
              </label></td>
              </tr>
          </table>
          <br />
          <br />
        </form>          </td>
        <td align="left" valign="top" class="tbritbg">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tbdowlft">&nbsp;</td>
        <td align="center" valign="middle" class="tbdowbg">&nbsp;</td>
        <td align="left" valign="top" class="tbdowrit">&nbsp;</td>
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
