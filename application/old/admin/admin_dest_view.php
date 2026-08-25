<?php
include('../connection.php');
 include('destination_action.php');
?>

<link href="stylesheet.css" rel="stylesheet" type="text/css" />
<link href="stylesheet1.css" rel="stylesheet" type="text/css" />
<link href="styles.css" rel="stylesheet" type="text/css" />


<body>
<table width="900" border="0" align="center" cellpadding="0" cellspacing="0">
  <tr>
    <td align="center" valign="top"><?php include("session_making.php");?></td>
  </tr>
  <tr>
    <td align="left" valign="top" height="10"></td>
  </tr>
  <tr>
    <td align="left" valign="top"><table width="100%" border="0" cellspacing="0" cellpadding="0">
      <tr>
        <td width="27" align="left" valign="top" class="tbtoplft"></td>
        <td width="846" align="center" valign="middle" class="tbtopbg"><span class="tttxt">Vendor Rate View</span></td>
        <td width="27" align="left" valign="top" class="tbtoprit">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="right" valign="middle" bgcolor="#F2FAFD"><a href="admin_destination_details.php"><img src="images/new_ico/add.jpg" alt="img" width="15" height="15" border="0" title="add" /></a><a href="admin_destination_details.php"></a></td>
        <td align="left" valign="top" class="tbritbg">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="center" valign="middle" bgcolor="#F2FAFD">
        <form name="form1" method="post" action="">
          <table bgcolor="#F4F4F4" align="center" cellpadding="0" cellspacing="0" width="44%" class="tablebor">
            <tr><td align="left"><table bgcolor="#F4F4F4" align="center" cellpadding="0" cellspacing="0" width="106%" class="tablebor">
            <tr>
              <td width="44%" align="left" class="formtxt">Vendor Name</td>
              <td colspan="4" align="left" class="formtxt">Zone</td>
              <td colspan="2" align="left" class="formtxt">Edit</td>
              </tr>
            <tr>
              <td colspan="7"><hr style="color:#F4F4F4;" /></td>
            </tr>
            <tr>
              <td align="left" class="fonttab"></td>
              <td width="3%" align="left" class="fonttab"></td>
              <td width="9%" align="left" class="fonttab"></td>
              <td width="14%" align="left" class="fonttab"></td>
              <td width="16%" align="left" class="fonttab"></td>
              <td width="14%" align="left"></td>
            </tr>
            <?php
											$sel = "select de.*,con.*,ve.* from t_dest_new AS de LEFT JOIN t_country AS con ON con.f_counid=de.f_destname LEFT JOIN t_vendor_details AS ve ON de.f_vname=ve.f_vendor_id where f_did!=''" ;
											$qr = mysql_query($sel);
											while($fetch = mysql_fetch_array($qr))
											{
											?>
            <tr>
              <td align="left" class="innerformtxt"><?php echo $fetch['f_vendor']; ?></td>
              <td colspan="4" align="left" class="innerformtxt"><?php echo $fetch['f_country']; ?></td>
              <td align="left">
                <a href="admin_destination_details_edit.php?id=<?php echo $fetch['f_did']; ?>"><img src="images/new_ico/edit.jpg" width="15" height="15" border="0" title="Edit" alt="Edit" /></a> </td>
            </tr>
            <?php } 
										?>
          </table></td>
									  </tr>
        </table> 
		    </form>         </td>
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
