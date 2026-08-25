<?php
include("session_making.php");
include('../connection.php');
include('tax_action.php');
?>
<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta http-equiv="Content-Type" content="text/html; charset=utf-8" />
<title>Universal Admin</title>
<link href="stylesheet.css" rel="stylesheet" type="text/css" />
<link href="stylesheet1.css" rel="stylesheet" type="text/css" />
<link href="styles.css" rel="stylesheet" type="text/css" />
</head>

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
        <td width="846" align="center" valign="middle" class="tbtopbg"><span class="tttxt">Tax View</span></td>
        <td width="27" align="left" valign="top" class="tbtoprit">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="right" valign="middle" bgcolor="#F2FAFD"><a href="admin_servicetax_details.php"><img src="images/new_ico/add.jpg" alt="img" width="15" height="15" border="0" title="add" /></a><a href="admin_servicetax_details.php"></a></td>
        <td align="left" valign="top" class="tbritbg">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="center" valign="middle" bgcolor="#F2FAFD">
        <form name="form1" method="post" action="">
									<table width="57%" height="82" border="0" align="center" cellpadding="0" cellspacing="0" bgcolor="#F4F4F4">
<tr>
                                          <td width="34%" align="left" valign="top" class="formtxt">Service Tax Desc</td>
                                          <td width="44%" align="left" valign="top" class="formtxt">Tax%</td>
                  <td width="22%" align="left" valign="top" class="formtxt">Actions</td>
                                      </tr>
                                        <tr><td colspan="7"><hr style="color:#F4F4F4;" /></td></tr>
                                <?php
											$select = "select * from t_tax_details";
											$qry = mysql_query($select);
											while($fetch = mysql_fetch_array($qry)){
											?>
                                        <tr>
                                          <td align="left" class="innerformtxt"><?php echo $fetch['f_tax_desc']; ?></td>
                                          <td align="left" class="innerformtxt"><?php echo $fetch['f_percent']; ?></td>
<td align="left" class="innerformtxt"><?php 
															if($fetch['f_status'] == "Active"){ ?>
																<a href="admin_tax_view.php?id=<?php echo $fetch['f_tax_id'];?>&amp;act=InActive&pid=<?php echo $_REQUEST['f_tax_id'];?>"><img src="images/new_ico/right.jpg" width="20" height="20"  border="0" title="Deactive" onClick="return confirm('Do you really want to Deactivate?');" /></a>
															<?php } else{ ?>
																<a href="admin_tax_view.php?id=<?php echo $fetch['f_tax_id'];?>&amp;act=Active&pid=<?php $_REQUEST['f_tax_id'];?>"><img src="images/new_ico/fals.jpg" width="20" height="20"  border="0" title="Active" onClick="return confirm('Do you really want to Activate?');" /></a>
															<?php }
														?>
														<a href="admin_servicetax_details_edit.php?id=<?php echo $fetch['f_tax_id']; ?>"><img src="images/new_ico/edit.jpg" width="15" height="15" border="0" title="Edit" alt="Edit" /></a>													</td>
                                      </tr>
                                        <?php }?>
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
